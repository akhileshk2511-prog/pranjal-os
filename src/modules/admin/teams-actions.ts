'use server';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { teamMembers, teams, users } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { diff } from '@/lib/audit';
import { teamInput } from './teams-schema';

export const saveTeam = action(
  { module: 'users', perm: 'edit', input: teamInput },
  async ({ tx, session, input, audit }) => {
    const memberIds = [...new Set(input.memberIds)];
    if (memberIds.length) {
      const found = await tx.select({ id: users.id }).from(users).where(and(inArray(users.id, memberIds), isNull(users.deletedAt)));
      if (found.length !== memberIds.length) throw new ActionError('Some members no longer exist. Refresh and try again');
    }
    const values = { name: input.name, kind: input.kind, branchId: input.branchId ?? null, managerUserId: input.leadUserId ?? null };
    let teamId: string;
    let changes;
    if (input.id) {
      const [before] = await tx.select().from(teams).where(and(eq(teams.id, input.id), isNull(teams.deletedAt))).limit(1);
      if (!before) throw new ActionError('Team not found');
      await tx.update(teams).set({ ...values, updatedBy: session.userId }).where(eq(teams.id, input.id));
      teamId = input.id;
      const prev = await tx.select({ userId: teamMembers.userId }).from(teamMembers).where(eq(teamMembers.teamId, teamId));
      changes = diff({ ...before, memberIds: prev.map((p) => p.userId).sort() }, { ...values, memberIds: [...memberIds].sort() });
      await tx.delete(teamMembers).where(eq(teamMembers.teamId, teamId));
    } else {
      const [row] = await tx
        .insert(teams)
        .values({ ...values, organisationId: session.orgId, createdBy: session.userId, updatedBy: session.userId })
        .returning({ id: teams.id });
      teamId = row!.id;
      changes = diff(null, { ...values, memberIds });
    }
    if (memberIds.length) {
      await tx.insert(teamMembers).values(
        memberIds.map((userId) => ({
          organisationId: session.orgId,
          teamId,
          userId,
          isLead: userId === input.leadUserId,
          createdBy: session.userId,
          updatedBy: session.userId,
        })),
      );
    }
    await audit({ action: input.id ? 'update' : 'create', entityType: 'teams', entityId: teamId, summary: `${input.id ? 'Updated' : 'Created'} team ${input.name}`, changes });
    return { id: teamId };
  },
);

export const setTeamDeleted = action(
  { module: 'users', perm: 'delete', input: z.object({ id: z.uuid(), deleted: z.boolean() }) },
  async ({ tx, session, input, audit }) => {
    const [row] = await tx
      .update(teams)
      .set({ deletedAt: input.deleted ? new Date() : null, updatedBy: session.userId })
      .where(eq(teams.id, input.id))
      .returning({ id: teams.id, name: teams.name });
    if (!row) throw new ActionError('Team not found');
    await audit({ action: input.deleted ? 'delete' : 'restore', entityType: 'teams', entityId: row.id, summary: `${input.deleted ? 'Deleted' : 'Restored'} team ${row.name}` });
    return { id: row.id };
  },
);
