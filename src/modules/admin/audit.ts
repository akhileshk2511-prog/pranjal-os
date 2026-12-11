'use server';
// Audit log viewer: queries and CSV export. Directors and super admins only.
import { and, asc, desc, eq, gte, isNull, lt, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { auditAction, auditLogs, users } from '@/db/schema';
import { requireSession } from '@/lib/auth';
import type { Session } from '@/lib/auth/types';
import { action, ActionError } from '@/lib/action';
import { ForbiddenError, can } from '@/lib/rbac';
import { toCsv } from './audit-csv';

export type AuditActionKey = (typeof auditAction.enumValues)[number];

export interface AuditRow {
  id: string;
  createdAt: string;
  actorId: string | null;
  actorName: string | null;
  actorType: string;
  action: AuditActionKey;
  entityType: string;
  entityId: string | null;
  summary: string | null;
  changes: Record<string, { from: unknown; to: unknown }> | null;
  meta: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
}

export interface AuditFacets {
  users: { id: string; name: string }[];
  entityTypes: string[];
  actions: AuditActionKey[];
}

const filterSchema = z.object({
  actorId: z.uuid().optional(),
  action: z.enum(auditAction.enumValues).optional(),
  entityType: z.string().max(60).optional(),
  entityId: z.string().trim().max(64).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** Cursor: createdAt ISO of the last row already loaded. */
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.number().int().min(1).max(5000).default(500),
});
export type AuditFilter = z.input<typeof filterSchema>;

function canViewAudit(session: Session): boolean {
  return (session.isSuperAdmin || session.roleKey === 'director') && can(session, 'audit', 'view');
}

function conditions(f: z.infer<typeof filterSchema>): SQL[] {
  const c: SQL[] = [];
  if (f.actorId) c.push(eq(auditLogs.actorId, f.actorId));
  if (f.action) c.push(eq(auditLogs.action, f.action));
  if (f.entityType) c.push(eq(auditLogs.entityType, f.entityType));
  if (f.entityId) c.push(sql`${auditLogs.entityId}::text ilike ${`${f.entityId.replace(/[%_]/g, '')}%`}`);
  // Dates are IST calendar days.
  if (f.from) c.push(gte(auditLogs.createdAt, sql`(${f.from}::date)::timestamp at time zone 'Asia/Kolkata'`));
  if (f.to) c.push(lt(auditLogs.createdAt, sql`((${f.to}::date) + 1)::timestamp at time zone 'Asia/Kolkata'`));
  if (f.before) c.push(lt(auditLogs.createdAt, new Date(f.before)));
  return c;
}

async function queryRows(session: Session, f: z.infer<typeof filterSchema>): Promise<AuditRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({ a: auditLogs, actorName: users.fullName })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .where(and(...conditions(f)))
      .orderBy(desc(auditLogs.createdAt))
      .limit(f.limit);
    return rows.map(({ a, actorName }) => ({
      id: a.id,
      createdAt: a.createdAt.toISOString(),
      actorId: a.actorId,
      actorName: actorName ?? null,
      actorType: a.actorType,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      summary: a.summary,
      changes: a.changes ?? null,
      meta: a.meta ?? null,
      ip: a.ip,
      userAgent: a.userAgent,
    }));
  });
}

export async function listAudit(filter: AuditFilter): Promise<AuditRow[]> {
  const session = await requireSession();
  if (!canViewAudit(session)) throw new ForbiddenError('audit', 'view');
  return queryRows(session, filterSchema.parse(filter));
}

export async function auditFacets(): Promise<AuditFacets> {
  const session = await requireSession();
  if (!canViewAudit(session)) throw new ForbiddenError('audit', 'view');
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [us, types] = await Promise.all([
      tx.select({ id: users.id, name: users.fullName }).from(users).where(isNull(users.deletedAt)).orderBy(asc(users.fullName)),
      tx.selectDistinct({ t: auditLogs.entityType }).from(auditLogs).orderBy(asc(auditLogs.entityType)),
    ]);
    return { users: us, entityTypes: types.map((t) => t.t), actions: [...auditAction.enumValues] };
  });
}

/** Exports the filtered log as CSV (up to 5,000 rows). The export itself is audited. */
export const exportAuditCsv = action(
  { module: 'audit', perm: 'export', input: filterSchema, audit: { action: 'export', entityType: 'audit_logs' } },
  async ({ session, input, setAudit }) => {
    if (!canViewAudit(session)) throw new ActionError('Only directors can export the audit log');
    const rows = await queryRows(session, { ...input, limit: Math.min(input.limit, 5000) });
    const filters = Object.fromEntries(Object.entries(input).filter(([k]) => k !== 'before' && k !== 'limit'));
    setAudit({ entityId: null, summary: `Exported ${rows.length} audit rows`, meta: { filters, rows: rows.length } });
    return { csv: toCsv(rows), rows: rows.length };
  },
);
