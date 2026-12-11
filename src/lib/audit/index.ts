import 'server-only';
import type { Tx } from '@/db/client';
import { auditLogs, type actorType, type auditAction } from '@/db/schema';

export type AuditActionKey = (typeof auditAction.enumValues)[number];
export type ActorType = (typeof actorType.enumValues)[number];
export type Changes = Record<string, { from: unknown; to: unknown }>;

export interface AuditEntry {
  orgId: string;
  actorType?: ActorType;
  actorId?: string | null;
  action: AuditActionKey;
  entityType: string;
  entityId?: string | null;
  summary?: string | null;
  changes?: Changes | null;
  meta?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

/** Appends an audit row inside the caller's transaction (so it commits or rolls back with the change). */
export async function writeAudit(tx: Tx, e: AuditEntry): Promise<void> {
  await tx.insert(auditLogs).values({
    organisationId: e.orgId,
    actorType: e.actorType ?? 'user',
    actorId: e.actorId ?? null,
    action: e.action,
    entityType: e.entityType,
    entityId: e.entityId ?? null,
    summary: e.summary ?? null,
    changes: e.changes ?? null,
    meta: e.meta ?? null,
    ip: e.ip ?? null,
    userAgent: e.userAgent ?? null,
    requestId: e.requestId ?? null,
    createdBy: e.actorType === 'user' || !e.actorType ? (e.actorId ?? null) : null,
  });
}

/** Field-level diff of two plain objects, ignoring timestamps and undefined keys in `after`. */
export function diff(before: Record<string, unknown> | null | undefined, after: Record<string, unknown>): Changes {
  const skip = new Set(['updatedAt', 'createdAt', 'updatedBy', 'createdBy']);
  const out: Changes = {};
  for (const [k, to] of Object.entries(after)) {
    if (to === undefined || skip.has(k)) continue;
    const from = before?.[k];
    if (JSON.stringify(from) !== JSON.stringify(to)) out[k] = { from: from ?? null, to };
  }
  return out;
}
