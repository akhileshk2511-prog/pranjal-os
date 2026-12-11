'use server';
// Roles and permissions: queries and actions. Every export checks the session.
import { and, asc, count, eq, isNull, like } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { fieldPermissions, rolePermissions, roles, users } from '@/db/schema';
import { requireSession } from '@/lib/auth';
import type { AppModule, DataScope, PermAction, PermissionMap } from '@/lib/auth/types';
import { action, ActionError } from '@/lib/action';
import { assertCan } from '@/lib/rbac';
import {
  cloneRoleSchema,
  deleteRoleSchema,
  diffFieldRules,
  diffPermissions,
  roleKeyFromName,
  saveRoleSchema,
  type FieldRuleRow,
} from './roles-matrix';

export interface RoleSummary {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
}

export interface RoleDetail extends RoleSummary {
  permissions: PermissionMap;
  fieldRules: FieldRuleRow[];
}

export async function listRoles(): Promise<RoleSummary[]> {
  const session = await requireSession();
  assertCan(session, 'roles', 'view');
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({ id: roles.id, key: roles.key, name: roles.name, description: roles.description, isSystem: roles.isSystem })
      .from(roles)
      .where(isNull(roles.deletedAt))
      .orderBy(asc(roles.isSystem), asc(roles.name));
    const counts = await tx
      .select({ roleId: users.roleId, n: count() })
      .from(users)
      .where(isNull(users.deletedAt))
      .groupBy(users.roleId);
    const byRole = new Map(counts.map((c) => [c.roleId, Number(c.n)]));
    return rows
      .map((r) => ({ ...r, userCount: byRole.get(r.id) ?? 0 }))
      .sort((a, b) => Number(b.isSystem) - Number(a.isSystem) || a.name.localeCompare(b.name));
  });
}

export async function getRole(roleId: string): Promise<RoleDetail | null> {
  const session = await requireSession();
  assertCan(session, 'roles', 'view');
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [role] = await tx.select().from(roles).where(and(eq(roles.id, roleId), isNull(roles.deletedAt))).limit(1);
    if (!role) return null;
    const [perms, fields, [uc]] = await Promise.all([
      tx.select().from(rolePermissions).where(and(eq(rolePermissions.roleId, roleId), isNull(rolePermissions.deletedAt))),
      tx
        .select({ entity: fieldPermissions.entity, field: fieldPermissions.field, access: fieldPermissions.access })
        .from(fieldPermissions)
        .where(and(eq(fieldPermissions.roleId, roleId), isNull(fieldPermissions.deletedAt)))
        .orderBy(asc(fieldPermissions.entity), asc(fieldPermissions.field)),
      tx.select({ n: count() }).from(users).where(and(eq(users.roleId, roleId), isNull(users.deletedAt))),
    ]);
    const permissions: PermissionMap = {};
    for (const p of perms) (permissions[p.module as AppModule] ??= {})[p.action as PermAction] = p.scope as DataScope;
    return {
      id: role.id,
      key: role.key,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      userCount: Number(uc?.n ?? 0),
      permissions,
      fieldRules: fields,
    };
  });
}

async function writeMatrix(
  tx: Tx,
  orgId: string,
  userId: string,
  roleId: string,
  permissions: PermissionMap,
  fieldRules: FieldRuleRow[],
) {
  await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
  const permRows = Object.entries(permissions).flatMap(([module, acts]) =>
    Object.entries(acts ?? {}).map(([act, scope]) => ({
      organisationId: orgId,
      roleId,
      module: module as AppModule,
      action: act as PermAction,
      scope: scope as DataScope,
      createdBy: userId,
      updatedBy: userId,
    })),
  );
  if (permRows.length) await tx.insert(rolePermissions).values(permRows);
  await tx.delete(fieldPermissions).where(eq(fieldPermissions.roleId, roleId));
  if (fieldRules.length) {
    await tx.insert(fieldPermissions).values(
      fieldRules.map((r) => ({ organisationId: orgId, roleId, ...r, createdBy: userId, updatedBy: userId })),
    );
  }
}

/** Saves name, description, permission matrix and field rules. Applies on the next request of each user. */
export const saveRole = action(
  { module: 'roles', perm: 'edit', input: saveRoleSchema, audit: { action: 'permission_change', entityType: 'roles' } },
  async ({ tx, session, input, setAudit }) => {
    const [role] = await tx.select().from(roles).where(and(eq(roles.id, input.roleId), isNull(roles.deletedAt))).limit(1);
    if (!role) throw new ActionError('Role not found');
    if (role.key === 'super_admin' && !session.isSuperAdmin) throw new ActionError('Only The Plugin can change the super admin role');

    const [beforePerms, beforeFields] = await Promise.all([
      tx.select().from(rolePermissions).where(eq(rolePermissions.roleId, role.id)),
      tx
        .select({ entity: fieldPermissions.entity, field: fieldPermissions.field, access: fieldPermissions.access })
        .from(fieldPermissions)
        .where(eq(fieldPermissions.roleId, role.id)),
    ]);
    const before: PermissionMap = {};
    for (const p of beforePerms) (before[p.module as AppModule] ??= {})[p.action as PermAction] = p.scope as DataScope;
    const permissions = input.permissions as PermissionMap;

    // Never let a director lock everyone out of role management.
    if (role.key === 'director' && !permissions.roles?.edit) {
      throw new ActionError('Directors must keep permission to edit roles');
    }

    const changes: Record<string, { from: unknown; to: unknown }> = {
      ...diffPermissions(before, permissions),
      ...diffFieldRules(beforeFields, input.fieldRules),
    };
    if (role.name !== input.name) changes.name = { from: role.name, to: input.name };
    if ((role.description ?? '') !== input.description) changes.description = { from: role.description, to: input.description };

    await tx
      .update(roles)
      .set({ name: input.name, description: input.description || null, updatedBy: session.userId })
      .where(eq(roles.id, role.id));
    await writeMatrix(tx, session.orgId, session.userId, role.id, permissions, input.fieldRules);

    const n = Object.keys(changes).length;
    setAudit({ entityId: role.id, summary: `Updated ${role.name}: ${n} change${n === 1 ? '' : 's'}`, changes });
    return { id: role.id, changeCount: n };
  },
);

/** Creates a custom role by copying another role's matrix and field rules. */
export const cloneRole = action(
  { module: 'roles', perm: 'create', input: cloneRoleSchema, audit: { action: 'create', entityType: 'roles' } },
  async ({ tx, session, input, setAudit }) => {
    const [src] = await tx.select().from(roles).where(and(eq(roles.id, input.sourceRoleId), isNull(roles.deletedAt))).limit(1);
    if (!src) throw new ActionError('Role to copy was not found');
    const base = roleKeyFromName(input.name);
    const taken = await tx.select({ key: roles.key }).from(roles).where(like(roles.key, `${base}%`));
    const keys = new Set(taken.map((t) => t.key));
    let key = base;
    for (let i = 2; keys.has(key); i++) key = `${base}_${i}`;

    const [created] = await tx
      .insert(roles)
      .values({
        organisationId: session.orgId,
        key,
        name: input.name,
        description: `Copy of ${src.name}`,
        isSystem: false,
        defaultScope: src.defaultScope,
        createdBy: session.userId,
        updatedBy: session.userId,
      })
      .returning({ id: roles.id });
    const id = created!.id;
    const [perms, fields] = await Promise.all([
      tx.select().from(rolePermissions).where(and(eq(rolePermissions.roleId, src.id), isNull(rolePermissions.deletedAt))),
      tx
        .select({ entity: fieldPermissions.entity, field: fieldPermissions.field, access: fieldPermissions.access })
        .from(fieldPermissions)
        .where(and(eq(fieldPermissions.roleId, src.id), isNull(fieldPermissions.deletedAt))),
    ]);
    const map: PermissionMap = {};
    for (const p of perms) (map[p.module as AppModule] ??= {})[p.action as PermAction] = p.scope as DataScope;
    await writeMatrix(tx, session.orgId, session.userId, id, map, fields);
    setAudit({ entityId: id, summary: `Created role ${input.name} from ${src.name}` });
    return { id };
  },
);

/** Soft deletes a custom role. System roles and roles still assigned to users cannot be deleted. */
export const deleteRole = action(
  { module: 'roles', perm: 'delete', input: deleteRoleSchema, audit: { action: 'delete', entityType: 'roles' } },
  async ({ tx, session, input, setAudit }) => {
    const [role] = await tx.select().from(roles).where(and(eq(roles.id, input.roleId), isNull(roles.deletedAt))).limit(1);
    if (!role) throw new ActionError('Role not found');
    if (role.isSystem) throw new ActionError('System roles cannot be deleted. You can change their permissions instead.');
    const [uc] = await tx.select({ n: count() }).from(users).where(and(eq(users.roleId, role.id), isNull(users.deletedAt)));
    if (Number(uc?.n ?? 0) > 0) throw new ActionError('Move the users on this role to another role first');
    await tx.update(roles).set({ deletedAt: new Date(), updatedBy: session.userId }).where(eq(roles.id, role.id));
    setAudit({ entityId: role.id, summary: `Deleted role ${role.name}` });
    return { id: role.id };
  },
);
