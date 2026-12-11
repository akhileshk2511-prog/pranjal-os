'use server';
// Sign-in sessions: my devices, revoke one or all others; directors can see and revoke anyone's.
import { and, asc, desc, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { userSessions, users } from '@/db/schema';
import { listSessions, requestMeta, requireSession, revokeSession } from '@/lib/auth';
import type { Session } from '@/lib/auth/types';
import { action, ActionError, type ActionResult } from '@/lib/action';
import { writeAudit } from '@/lib/audit';
import { ForbiddenError, can } from '@/lib/rbac';

export interface SessionView {
  id: string;
  device: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastActiveAt: string;
  current: boolean;
}

export interface UserSessionsView {
  userId: string;
  fullName: string;
  email: string;
  roleName: string | null;
  sessions: SessionView[];
}

const idSchema = z.object({ sessionId: z.uuid() });

function isManagerOfSessions(s: Session): boolean {
  return (s.isSuperAdmin || s.roleKey === 'director') && can(s, 'users', 'edit');
}

async function auditSelf(session: Session, summary: string, entityId: string | null, meta?: Record<string, unknown>) {
  const m = await requestMeta();
  await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) =>
    writeAudit(tx, {
      orgId: session.orgId,
      actorId: session.userId,
      action: 'logout',
      entityType: 'user_sessions',
      entityId,
      summary,
      meta: meta ?? null,
      ip: m.ip,
      userAgent: m.userAgent,
    }),
  );
}

export async function listMySessions(): Promise<SessionView[]> {
  const rows = await listSessions();
  return rows.map((r) => ({
    id: r.id,
    device: r.device,
    ip: r.ip,
    userAgent: r.userAgent,
    createdAt: r.createdAt.toISOString(),
    lastActiveAt: r.lastActiveAt.toISOString(),
    current: r.current,
  }));
}

export async function revokeMySession(raw: z.input<typeof idSchema>): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const parsed = idSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'Invalid session' };
  if (parsed.data.sessionId === session.sessionId) return { ok: false, error: 'Use Sign out to end this session' };
  try {
    await revokeSession(parsed.data.sessionId);
  } catch {
    return { ok: false, error: 'Session not found' };
  }
  await auditSelf(session, 'Signed out a device', parsed.data.sessionId);
  return { ok: true, data: { id: parsed.data.sessionId } };
}

export async function revokeMyOtherSessions(): Promise<ActionResult<{ count: number }>> {
  const session = await requireSession();
  const revoked = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) =>
    tx
      .update(userSessions)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(userSessions.userId, session.userId), ne(userSessions.id, session.sessionId), isNull(userSessions.revokedAt)))
      .returning({ id: userSessions.id }),
  );
  await auditSelf(session, `Signed out ${revoked.length} other device${revoked.length === 1 ? '' : 's'}`, null, { count: revoked.length });
  return { ok: true, data: { count: revoked.length } };
}

/** Directors: active sessions for every user in the organisation. */
export async function listAllUserSessions(): Promise<UserSessionsView[]> {
  const session = await requireSession();
  if (!isManagerOfSessions(session)) throw new ForbiddenError('users', 'edit');
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({ s: userSessions, u: { id: users.id, fullName: users.fullName, email: users.email } })
      .from(users)
      .leftJoin(
        userSessions,
        and(
          eq(userSessions.userId, users.id),
          isNull(userSessions.revokedAt),
          isNull(userSessions.deletedAt),
          or(isNull(userSessions.expiresAt), gt(userSessions.expiresAt, sql`now()`)),
        ),
      )
      .where(isNull(users.deletedAt))
      .orderBy(asc(users.fullName), desc(userSessions.lastActiveAt));
    const roleRows = await tx.execute<{ id: string; name: string }>(
      sql`select u.id, r.name from users u join roles r on r.id = u.role_id where u.deleted_at is null`,
    );
    const roleByUser = new Map(Array.from(roleRows).map((r) => [r.id, r.name]));
    const byUser = new Map<string, UserSessionsView>();
    for (const { s, u } of rows) {
      let v = byUser.get(u.id);
      if (!v) {
        v = { userId: u.id, fullName: u.fullName, email: u.email, roleName: roleByUser.get(u.id) ?? null, sessions: [] };
        byUser.set(u.id, v);
      }
      if (s) {
        v.sessions.push({
          id: s.id,
          device: s.device,
          ip: s.ip,
          userAgent: s.userAgent,
          createdAt: s.createdAt.toISOString(),
          lastActiveAt: s.lastActiveAt.toISOString(),
          current: s.id === session.sessionId,
        });
      }
    }
    return [...byUser.values()];
  });
}

/** Directors: remote sign-out of any user's session. Takes effect on that browser's next request. */
export const revokeUserSession = action(
  { module: 'users', perm: 'edit', input: idSchema, audit: { action: 'logout', entityType: 'user_sessions' } },
  async ({ tx, session, input, setAudit }) => {
    if (!isManagerOfSessions(session)) throw new ActionError('Only directors can sign out other users');
    const [row] = await tx
      .update(userSessions)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(userSessions.id, input.sessionId), isNull(userSessions.revokedAt)))
      .returning({ id: userSessions.id, userId: userSessions.userId });
    if (!row) throw new ActionError('Session not found or already ended');
    const [u] = await tx.select({ name: users.fullName }).from(users).where(eq(users.id, row.userId)).limit(1);
    setAudit({ entityId: row.id, summary: `Remotely signed out ${u?.name ?? 'a user'}`, meta: { userId: row.userId } });
    return { id: row.id };
  },
);
