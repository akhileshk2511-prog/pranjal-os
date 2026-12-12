// Local auth adapter: bcrypt passwords in user_credentials, opaque tokens hashed in user_sessions.
// Uses ownerDb() because the organisation is not known until the user or session is resolved.
import 'server-only';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { ownerDb } from '@/db/client';
import {
  fieldPermissions, organisations, otpChallenges, rolePermissions, roles, teamMembers, userCredentials, userSessions, users,
} from '@/db/schema';
import { generateOtp, generateToken, hashToken, normalizePhone, safeEqualHex, verifyPassword } from '@/lib/auth/crypto';
import type { AppModule, DataScope, FieldAccessLevel, FieldRuleMap, PermAction, PermissionMap, RoleKey, Session } from '@/lib/auth/types';
import type { AuthAdapter, AuthResult, IssuedSession, SessionMeta, SessionSummary } from './types';

const SESSION_DAYS = 30;
const MAGIC_LINK_MINUTES = 15;
const OTP_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
/** bcrypt hash of a random throwaway string; only used to equalise timing for unknown emails. */
const TIMING_DUMMY_HASH = '$2b$10$apdOd0CuOia8/OCvmWNmn.L7BnRYsaF5MuFfu5odUagvipmTglsU6';
const isProd = () => process.env.NODE_ENV === 'production';

type UserRow = typeof users.$inferSelect;

async function findActiveUserBy(cond: ReturnType<typeof eq>): Promise<UserRow | null> {
  const db = ownerDb();
  const rows = await db
    .select()
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(and(cond, isNull(users.deletedAt), isNull(organisations.deletedAt)))
    .limit(2);
  // Same email in two orgs: login by email is ambiguous, refuse (tenant picker comes with multi-tenant onboarding).
  if (rows.length !== 1) return null;
  return rows[0]!.users;
}

async function issueSession(user: UserRow, meta: SessionMeta): Promise<IssuedSession> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const [row] = await ownerDb()
    .insert(userSessions)
    .values({
      organisationId: user.organisationId,
      userId: user.id,
      tokenHash: hashToken(token),
      device: describeDevice(meta.userAgent),
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
      expiresAt,
      createdBy: user.id,
    })
    .returning({ id: userSessions.id });
  await ownerDb().update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, user.id));
  return { token, sessionId: row!.id, expiresAt };
}

function describeDevice(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Unknown OS';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${browser} on ${os}`;
}

function guard(user: UserRow | null): AuthResult<UserRow> {
  if (!user) return { ok: false, reason: 'not_found' };
  if (!user.isActive) return { ok: false, reason: 'inactive' };
  return { ok: true, value: user };
}

export async function loadPermissions(roleId: string): Promise<PermissionMap> {
  const rows = await ownerDb()
    .select({ module: rolePermissions.module, action: rolePermissions.action, scope: rolePermissions.scope })
    .from(rolePermissions)
    .where(and(eq(rolePermissions.roleId, roleId), isNull(rolePermissions.deletedAt)));
  const map: PermissionMap = {};
  for (const r of rows) {
    (map[r.module as AppModule] ??= {})[r.action as PermAction] = r.scope as DataScope;
  }
  return map;
}

/** Field rules for a role, read on every request so permission edits apply on the next request. */
export async function loadFieldRules(roleId: string): Promise<FieldRuleMap> {
  const rows = await ownerDb()
    .select({ entity: fieldPermissions.entity, field: fieldPermissions.field, access: fieldPermissions.access })
    .from(fieldPermissions)
    .where(and(eq(fieldPermissions.roleId, roleId), isNull(fieldPermissions.deletedAt)));
  const map: FieldRuleMap = {};
  for (const r of rows) (map[r.entity] ??= {})[r.field] = r.access as FieldAccessLevel;
  return map;
}

export const localAuth: AuthAdapter = {
  name: 'local',

  async signInWithPassword(email, password, meta) {
    const user = await findActiveUserBy(eq(sql`lower(${users.email})`, email.trim().toLowerCase()));
    const g = guard(user);
    // Same response for unknown user and wrong password.
    if (!g.ok) {
      // Spend the same bcrypt time as a real check, so response time does not reveal which emails exist.
      await verifyPassword(password, TIMING_DUMMY_HASH);
      return { ok: false, reason: g.reason === 'inactive' ? 'inactive' : 'invalid_credentials' };
    }
    const [cred] = await ownerDb().select().from(userCredentials).where(eq(userCredentials.userId, g.value.id)).limit(1);
    if (!cred || !(await verifyPassword(password, cred.passwordHash))) return { ok: false, reason: 'invalid_credentials' };
    return { ok: true, value: await issueSession(g.value, meta) };
  },

  async createMagicLink(email) {
    const user = await findActiveUserBy(eq(sql`lower(${users.email})`, email.trim().toLowerCase()));
    const g = guard(user);
    if (!g.ok) return g;
    const token = generateToken();
    await ownerDb().insert(otpChallenges).values({
      organisationId: g.value.organisationId,
      phone: `email:${g.value.email.toLowerCase()}`, // otp_challenges doubles as the magic-link store
      purpose: 'staff_login',
      codeHash: hashToken(token),
      expiresAt: new Date(Date.now() + MAGIC_LINK_MINUTES * 60_000),
      createdBy: g.value.id,
    });
    return { ok: true, value: { token } };
  },

  async consumeMagicLink(token, meta) {
    const db = ownerDb();
    const [ch] = await db
      .update(otpChallenges)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(otpChallenges.codeHash, hashToken(token)),
          eq(otpChallenges.purpose, 'staff_login'),
          isNull(otpChallenges.consumedAt),
          gt(otpChallenges.expiresAt, new Date()),
          sql`${otpChallenges.phone} like 'email:%'`,
        ),
      )
      .returning();
    if (!ch) return { ok: false, reason: 'expired' };
    const email = ch.phone.slice('email:'.length);
    const g = guard(await findActiveUserBy(eq(sql`lower(${users.email})`, email)));
    if (!g.ok) return g;
    return { ok: true, value: await issueSession(g.value, meta) };
  },

  async startPhoneOtp(phone) {
    const e164 = normalizePhone(phone);
    if (!e164) return { ok: false, reason: 'not_found' };
    const g = guard(await findActiveUserBy(eq(users.phone, e164)));
    if (!g.ok) return g;
    const code = generateOtp();
    await ownerDb().insert(otpChallenges).values({
      organisationId: g.value.organisationId,
      phone: e164,
      purpose: 'staff_login',
      codeHash: hashToken(`${e164}:${code}`),
      expiresAt: new Date(Date.now() + OTP_MINUTES * 60_000),
      createdBy: g.value.id,
    });
    // Mock SMS: the code goes to the server log. Never sent anywhere in development.
    console.info(`[auth:otp-mock] staff login code for ${e164}: ${code}`);
    return { ok: true, value: isProd() ? {} : { devCode: code } };
  },

  async verifyPhoneOtp(phone, code, meta) {
    const e164 = normalizePhone(phone);
    if (!e164) return { ok: false, reason: 'invalid_credentials' };
    const db = ownerDb();
    const [ch] = await db
      .select()
      .from(otpChallenges)
      .where(and(eq(otpChallenges.phone, e164), eq(otpChallenges.purpose, 'staff_login'), isNull(otpChallenges.consumedAt), gt(otpChallenges.expiresAt, new Date())))
      .orderBy(sql`${otpChallenges.createdAt} desc`)
      .limit(1);
    if (!ch) return { ok: false, reason: 'expired' };
    if (ch.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, reason: 'too_many_attempts' };
    if (!safeEqualHex(ch.codeHash, hashToken(`${e164}:${code.trim()}`))) {
      await db.update(otpChallenges).set({ attempts: ch.attempts + 1 }).where(eq(otpChallenges.id, ch.id));
      return { ok: false, reason: 'invalid_credentials' };
    }
    await db.update(otpChallenges).set({ consumedAt: new Date() }).where(eq(otpChallenges.id, ch.id));
    const g = guard(await findActiveUserBy(eq(users.phone, e164)));
    if (!g.ok) return g;
    return { ok: true, value: await issueSession(g.value, meta) };
  },

  async devSignIn(email, meta) {
    if (isProd()) return { ok: false, reason: 'invalid_credentials' };
    const g = guard(await findActiveUserBy(eq(sql`lower(${users.email})`, email.trim().toLowerCase())));
    if (!g.ok) return g;
    return { ok: true, value: await issueSession(g.value, meta) };
  },

  async resolveSession(token) {
    if (!token) return null;
    const db = ownerDb();
    // Times are compared in SQL (now()) so render paths never read the JS clock (Cache Components rule).
    const [row] = await db
      .select({ s: userSessions, u: users, r: roles, o: organisations })
      .from(userSessions)
      .innerJoin(users, eq(users.id, userSessions.userId))
      .innerJoin(roles, eq(roles.id, users.roleId))
      .innerJoin(organisations, eq(organisations.id, userSessions.organisationId))
      .where(
        and(
          eq(userSessions.tokenHash, hashToken(token)),
          isNull(userSessions.revokedAt),
          isNull(userSessions.deletedAt),
          or(isNull(userSessions.expiresAt), gt(userSessions.expiresAt, sql`now()`)),
          isNull(users.deletedAt),
          eq(users.isActive, true),
          isNull(organisations.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    const [teams, permissions, fieldRules] = await Promise.all([
      db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.userId, row.u.id), isNull(teamMembers.deletedAt))),
      loadPermissions(row.r.id),
      loadFieldRules(row.r.id),
    ]);
    // Touch at most once a minute to keep writes cheap (condition evaluated in SQL).
    void db
      .update(userSessions)
      .set({ lastActiveAt: sql`now()` })
      .where(and(eq(userSessions.id, row.s.id), sql`${userSessions.lastActiveAt} < now() - interval '1 minute'`))
      .catch(() => {});
    const locale = (['en', 'hi', 'mr'] as const).find((l) => l === row.u.locale) ?? 'en';
    const session: Session = {
      sessionId: row.s.id,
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
      locale,
      permissions,
      fieldRules,
    };
    return session;
  },

  async revokeSession(sessionId, orgId) {
    await ownerDb()
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.id, sessionId), eq(userSessions.organisationId, orgId)));
  },

  async revokeByToken(token) {
    await ownerDb().update(userSessions).set({ revokedAt: new Date() }).where(eq(userSessions.tokenHash, hashToken(token)));
  },

  async listSessions(userId, orgId, currentSessionId) {
    const rows = await ownerDb()
      .select()
      .from(userSessions)
      .where(
        and(
          eq(userSessions.userId, userId),
          eq(userSessions.organisationId, orgId),
          isNull(userSessions.revokedAt),
          or(isNull(userSessions.expiresAt), gt(userSessions.expiresAt, sql`now()`)),
        ),
      )
      .orderBy(sql`${userSessions.lastActiveAt} desc`);
    return rows.map<SessionSummary>((r) => ({
      id: r.id,
      device: r.device,
      ip: r.ip,
      userAgent: r.userAgent,
      createdAt: r.createdAt,
      lastActiveAt: r.lastActiveAt,
      expiresAt: r.expiresAt,
      current: r.id === currentSessionId,
    }));
  },
};
