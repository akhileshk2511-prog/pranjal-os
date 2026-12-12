'use server';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { roles, teamMembers, teams, userCredentials, userSessions, users } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { diff } from '@/lib/audit';
import { hashPassword } from '@/lib/auth/crypto';
import type { Session } from '@/lib/auth/types';
import { createUserInput, generateTempPassword, setActiveInput, updateUserInput } from './users-schema';
import { devToolsEnabled } from '@/lib/dev-tools';

async function assertRoleAllowed(tx: Tx, session: Session, roleId: string) {
  const [role] = await tx.select({ key: roles.key }).from(roles).where(and(eq(roles.id, roleId), isNull(roles.deletedAt))).limit(1);
  if (!role) throw new ActionError('Pick a role', { roleId: ['Pick a role'] });
  if (role.key === 'super_admin' && !session.isSuperAdmin) throw new ActionError('Only The Plugin can assign the platform admin role', { roleId: ['Not allowed'] });
}

async function assertEmailFree(tx: Tx, email: string, exceptId?: string) {
  const conds = [eq(users.email, email), isNull(users.deletedAt)];
  if (exceptId) conds.push(ne(users.id, exceptId));
  const [hit] = await tx.select({ id: users.id }).from(users).where(and(...conds)).limit(1);
  if (hit) throw new ActionError('Someone already uses this email', { email: ['Someone already uses this email'] });
}

async function setMemberships(tx: Tx, session: Session, userId: string, teamIds: string[]) {
  const ids = [...new Set(teamIds)];
  if (ids.length) {
    const found = await tx.select({ id: teams.id }).from(teams).where(and(inArray(teams.id, ids), isNull(teams.deletedAt)));
    if (found.length !== ids.length) throw new ActionError('Some teams no longer exist. Refresh and try again');
  }
  const current = await tx.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, userId));
  const have = new Set(current.map((c) => c.teamId));
  const remove = [...have].filter((t) => !ids.includes(t));
  const add = ids.filter((t) => !have.has(t));
  if (remove.length) await tx.delete(teamMembers).where(and(eq(teamMembers.userId, userId), inArray(teamMembers.teamId, remove)));
  if (add.length) {
    await tx.insert(teamMembers).values(add.map((teamId) => ({ organisationId: session.orgId, teamId, userId, createdBy: session.userId, updatedBy: session.userId })));
  }
}

export const createUser = action(
  { module: 'users', perm: 'create', input: createUserInput },
  async ({ tx, session, input, audit }) => {
    await assertRoleAllowed(tx, session, input.roleId);
    await assertEmailFree(tx, input.email);
    const values = {
      fullName: input.fullName,
      displayName: input.fullName.split(' ')[0] ?? input.fullName,
      email: input.email,
      phone: input.phone ?? null,
      title: input.title ?? null,
      roleId: input.roleId,
      branchId: input.branchId ?? null,
      managerId: input.managerId ?? null,
      languages: input.languages,
      territoryIds: input.territoryIds,
    };
    const [row] = await tx
      .insert(users)
      .values({ ...values, organisationId: session.orgId, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: users.id });
    const id = row!.id;
    const tempPassword = generateTempPassword();
    await tx.insert(userCredentials).values({ organisationId: session.orgId, userId: id, passwordHash: await hashPassword(tempPassword), createdBy: session.userId, updatedBy: session.userId });
    await setMemberships(tx, session, id, input.teamIds);
    await audit({ action: 'create', entityType: 'users', entityId: id, summary: `Added ${values.fullName}`, changes: diff(null, { ...values, teamIds: input.teamIds }) });
    // The temporary password is returned once so the director can pass it on. Email invites arrive with M7 adapters.
    return { id, tempPassword: devToolsEnabled() ? tempPassword : null };
  },
);

export const updateUser = action(
  { module: 'users', perm: 'edit', input: updateUserInput },
  async ({ tx, session, input, audit }) => {
    const [before] = await tx.select().from(users).where(and(eq(users.id, input.id), isNull(users.deletedAt))).limit(1);
    if (!before) throw new ActionError('Person not found');
    if (input.id === session.userId && input.roleId !== before.roleId) throw new ActionError('You cannot change your own role', { roleId: ['Ask another director'] });
    if (input.id === session.userId && !input.isActive) throw new ActionError('You cannot deactivate yourself');
    if (input.roleId !== before.roleId) await assertRoleAllowed(tx, session, input.roleId);
    await assertEmailFree(tx, input.email, input.id);
    const values = {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone ?? null,
      title: input.title ?? null,
      roleId: input.roleId,
      branchId: input.branchId ?? null,
      managerId: input.managerId ?? null,
      languages: input.languages,
      territoryIds: input.territoryIds,
      isActive: input.isActive,
    };
    await tx.update(users).set({ ...values, updatedBy: session.userId }).where(eq(users.id, input.id));
    const prevTeams = await tx.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, input.id));
    await setMemberships(tx, session, input.id, input.teamIds);
    if (!input.isActive && before.isActive) await revokeAllSessions(tx, input.id);
    const changes = diff({ ...before, teamIds: prevTeams.map((t) => t.teamId).sort() }, { ...values, teamIds: [...input.teamIds].sort() });
    const roleChanged = input.roleId !== before.roleId;
    await audit({ action: roleChanged ? 'permission_change' : 'update', entityType: 'users', entityId: input.id, summary: `Updated ${values.fullName}`, changes });
    return { id: input.id };
  },
);

async function revokeAllSessions(tx: Tx, userId: string) {
  await tx.update(userSessions).set({ revokedAt: new Date() }).where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
}

/** Deactivate (soft, reversible with the undo toast) or reactivate. Deactivating signs the person out everywhere. */
export const setUserActive = action(
  { module: 'users', perm: 'edit', input: setActiveInput },
  async ({ tx, session, input, audit }) => {
    if (input.id === session.userId && !input.isActive) throw new ActionError('You cannot deactivate yourself');
    const [row] = await tx
      .update(users)
      .set({ isActive: input.isActive, updatedBy: session.userId })
      .where(and(eq(users.id, input.id), isNull(users.deletedAt)))
      .returning({ id: users.id, fullName: users.fullName });
    if (!row) throw new ActionError('Person not found');
    if (!input.isActive) await revokeAllSessions(tx, input.id);
    await audit({
      action: 'update',
      entityType: 'users',
      entityId: row.id,
      summary: `${input.isActive ? 'Reactivated' : 'Deactivated'} ${row.fullName}`,
      changes: { isActive: { from: !input.isActive, to: input.isActive } },
    });
    return { id: row.id };
  },
);
