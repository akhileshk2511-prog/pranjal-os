// RBAC helpers. Pure functions on a Session; safe on server and client.
import { sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { AppModule, DataScope, PermAction, RoleKey, Session } from '@/lib/auth/types';
import { DEFAULT_FIELD_RULES, type FieldAccess, type FieldRules } from './matrix';

export { DEFAULT_PERMISSIONS, DEFAULT_FIELD_RULES, ROLE_META, ALL_MODULES, ALL_ACTIONS } from './matrix';

type SessionLike = Pick<Session, 'permissions' | 'isSuperAdmin'>;

export function scopeFor(session: SessionLike, module: AppModule, action: PermAction): DataScope | null {
  if (session.isSuperAdmin) return 'all';
  return session.permissions[module]?.[action] ?? null;
}

export function can(session: SessionLike, module: AppModule, action: PermAction): boolean {
  return scopeFor(session, module, action) !== null;
}

export class ForbiddenError extends Error {
  constructor(public module: AppModule, public perm: PermAction) {
    super(`You do not have permission to ${perm} ${module.replace(/_/g, ' ')}`);
    this.name = 'ForbiddenError';
  }
}

export function assertCan(session: SessionLike, module: AppModule, action: PermAction): DataScope {
  const scope = scopeFor(session, module, action);
  if (!scope) throw new ForbiddenError(module, action);
  return scope;
}

/**
 * Masks an Indian phone number, keeping the first digit of the 10-digit number and the last 3.
 * "+91 90000 01234" -> "+91 9XXXX XX234". Non-matching input is masked except for its last 3 digits.
 */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return phone ?? null;
  const digits = phone.replace(/\D/g, '');
  const national = digits.length >= 10 ? digits.slice(-10) : digits;
  if (national.length === 10) {
    return `+91 ${national[0]}XXXX XX${national.slice(-3)}`;
  }
  return national.length > 3 ? `${'X'.repeat(national.length - 3)}${national.slice(-3)}` : 'XXX';
}

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return email ?? null;
  const [user, domain] = email.split('@');
  if (!user || !domain) return 'hidden';
  return `${user[0]}${'*'.repeat(Math.max(user.length - 1, 2))}@${domain}`;
}

function maskValue(field: string, value: unknown): unknown {
  if (typeof value !== 'string') return value === null || value === undefined ? value : '••••';
  if (/mail/i.test(field)) return maskEmail(value);
  if (/phone|mobile|whatsapp/i.test(field)) return maskPhone(value);
  return '••••';
}

type FieldSession = Pick<Session, 'roleKey' | 'isSuperAdmin' | 'fieldRules'>;

/** Field rules for a session: the DB rules loaded at sign-in, else the role defaults. */
export function fieldRulesFor(session: FieldSession): FieldRules {
  return session.fieldRules ?? DEFAULT_FIELD_RULES[session.roleKey as RoleKey] ?? {};
}

export function fieldAccess(session: FieldSession, entity: string, field: string): FieldAccess {
  if (session.isSuperAdmin) return 'edit';
  return fieldRulesFor(session)[entity]?.[field] ?? 'edit';
}

/** Returns a copy of row with masked/hidden fields applied for this session's role. */
export function applyFieldMask<T extends Record<string, unknown>>(
  session: FieldSession,
  entity: string,
  row: T,
): T {
  if (session.isSuperAdmin) return row;
  const rules = fieldRulesFor(session)[entity];
  if (!rules) return row;
  const out: Record<string, unknown> = { ...row };
  for (const [field, access] of Object.entries(rules)) {
    if (!(field in out)) continue;
    if (access === 'hidden') delete out[field];
    else if (access === 'masked') out[field] = maskValue(field, out[field]);
  }
  return out as T;
}

/**
 * SQL condition restricting rows to the session's data scope for (module, action).
 * ownerCol: the column holding the owning user id (e.g. leads.ownerId).
 * Returns undefined for 'all' (no extra filter) and sql`false` when access is denied.
 */
export function scopeWhere(
  session: Pick<Session, 'permissions' | 'isSuperAdmin' | 'userId' | 'teamIds' | 'branchId'>,
  module: AppModule,
  action: PermAction,
  ownerCol: AnyPgColumn,
): SQL | undefined {
  const scope = scopeFor(session, module, action);
  switch (scope) {
    case 'all':
      return undefined;
    case 'branch':
      if (!session.branchId) return sql`${ownerCol} = ${session.userId}`;
      return sql`${ownerCol} in (select u.id from users u where u.branch_id = ${session.branchId} and u.deleted_at is null)`;
    case 'team': {
      if (session.teamIds.length === 0) return sql`${ownerCol} = ${session.userId}`;
      const ids = sql.join(session.teamIds.map((id) => sql`${id}::uuid`), sql`, `);
      return sql`(${ownerCol} = ${session.userId} or ${ownerCol} in (select tm.user_id from team_members tm where tm.team_id in (${ids}) and tm.deleted_at is null))`;
    }
    case 'own':
      return sql`${ownerCol} = ${session.userId}`;
    default:
      return sql`false`;
  }
}
