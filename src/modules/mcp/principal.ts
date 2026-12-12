// Builds a Session for a user id, for callers that are not a browser: the MCP server (acting as the person who created
// the API key) and background jobs such as the daily briefing. Same shape and permissions as a signed-in session.
import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import { ownerDb } from '@/db/client';
import { apiKeys, organisations, roles, teamMembers, users } from '@/db/schema';
import { loadFieldRules, loadPermissions } from '@/integrations/auth/local';
import type { RoleKey, Session } from '@/lib/auth/types';

/** Session for an active user in an active organisation, or null. */
export async function sessionForUserId(userId: string, orgId: string, sessionId = 'system'): Promise<Session | null> {
  const db = ownerDb();
  const [row] = await db
    .select({ u: users, r: roles, o: organisations })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(and(eq(users.id, userId), eq(users.organisationId, orgId), eq(users.isActive, true), isNull(users.deletedAt), isNull(organisations.deletedAt)))
    .limit(1);
  if (!row) return null;
  const [teams, permissions, fieldRules] = await Promise.all([
    db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.userId, userId), isNull(teamMembers.deletedAt))),
    loadPermissions(row.r.id),
    loadFieldRules(row.r.id),
  ]);
  return {
    sessionId,
    userId: row.u.id,
    orgId: row.o.id,
    orgName: row.o.name,
    roleKey: row.r.key as RoleKey,
    roleName: row.r.name,
    fullName: row.u.fullName,
    email: row.u.email,
    avatarUrl: row.u.avatarUrl,
    branchId: row.u.branchId,
    teamIds: teams.map((t) => t.teamId),
    isSuperAdmin: row.u.isSuperAdmin,
    locale: (['en', 'hi', 'mr'] as const).find((l) => l === row.u.locale) ?? 'en',
    permissions,
    fieldRules,
  };
}

/** The person an API key acts for: whoever created it. Keys with no creator cannot use MCP. */
export async function sessionForApiKey(keyId: string, orgId: string): Promise<Session | null> {
  const [k] = await ownerDb().select({ createdBy: apiKeys.createdBy }).from(apiKeys).where(and(eq(apiKeys.id, keyId), eq(apiKeys.organisationId, orgId))).limit(1);
  if (!k?.createdBy) return null;
  return sessionForUserId(k.createdBy, orgId, `api_key:${keyId}`);
}
