// Read side for calling lists. All numbers are masked; raw phones never leave the server.
import 'server-only';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { callQueueItems, callQueueMembers, callQueues, callScripts, campaigns, contacts, dispositions, leads, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { maskPhone } from '@/lib/rbac';
import { complianceCheck, progressPercent, type ProgressCounts } from './service';

export interface QueueSummary {
  id: string;
  name: string;
  listKind: 'enquired' | 'cold';
  mode: 'manual' | 'preview' | 'power';
  status: 'draft' | 'active' | 'paused' | 'completed';
  dndScrub: 'not_required' | 'pending' | 'done' | 'failed';
  uses140Series: boolean;
  callerIdNumber: string | null;
  campaignName: string | null;
  counts: ProgressCounts;
  progress: number;
  members: { id: string; name: string; dailyTarget: number | null }[];
  compliance: { ok: boolean; problems: string[]; needsScrub: boolean };
  maxAttempts: number;
  createdAt: string;
}

const EMPTY: ProgressCounts = { total: 0, pending: 0, inProgress: 0, done: 0, skipped: 0, dndBlocked: 0, maxAttempts: 0, connects: 0 };

/** Callers and agents see the lists they are members of; managers see all. */
function visibleQueues(session: Session) {
  if (session.roleKey === 'caller' || session.roleKey === 'agent') {
    return sql`exists (select 1 from call_queue_members m where m.queue_id = ${callQueues.id} and m.user_id = ${session.userId})`;
  }
  return sql`true`;
}

export async function listQueues(tx: Tx, session: Session, id?: string): Promise<QueueSummary[]> {
  const qs = await tx
    .select({ q: callQueues, campaignName: campaigns.name })
    .from(callQueues)
    .leftJoin(campaigns, eq(campaigns.id, callQueues.campaignId))
    .where(and(isNull(callQueues.deletedAt), visibleQueues(session), id ? eq(callQueues.id, id) : undefined))
    .orderBy(sql`case ${callQueues.status} when 'active' then 0 when 'paused' then 1 when 'draft' then 2 else 3 end`, desc(callQueues.createdAt));
  if (!qs.length) return [];
  const ids = qs.map((r) => r.q.id);
  const counts = await tx
    .select({ queueId: callQueueItems.queueId, status: callQueueItems.status, n: sql<number>`count(*)::int` })
    .from(callQueueItems)
    .where(and(inArray(callQueueItems.queueId, ids), isNull(callQueueItems.deletedAt)))
    .groupBy(callQueueItems.queueId, callQueueItems.status);
  const members = await tx
    .select({ queueId: callQueueMembers.queueId, id: users.id, name: users.fullName, dailyTarget: callQueueMembers.dailyTarget })
    .from(callQueueMembers)
    .innerJoin(users, eq(users.id, callQueueMembers.userId))
    .where(inArray(callQueueMembers.queueId, ids))
    .orderBy(asc(users.fullName));
  return qs.map(({ q, campaignName }) => {
    const c: ProgressCounts = { ...EMPTY, connects: Number(q.stats.connects ?? 0) };
    for (const r of counts.filter((x) => x.queueId === q.id)) {
      const n = Number(r.n);
      c.total += n;
      if (r.status === 'pending') c.pending = n;
      else if (r.status === 'in_progress') c.inProgress = n;
      else if (r.status === 'done') c.done = n;
      else if (r.status === 'skipped') c.skipped = n;
      else if (r.status === 'dnd_blocked') c.dndBlocked = n;
      else if (r.status === 'max_attempts') c.maxAttempts = n;
    }
    return {
      id: q.id,
      name: q.name,
      listKind: q.listKind,
      mode: q.mode,
      status: q.status,
      dndScrub: q.dndScrub,
      uses140Series: q.uses140Series,
      callerIdNumber: q.callerIdNumber,
      campaignName,
      counts: c,
      progress: progressPercent(c),
      members: members.filter((m) => m.queueId === q.id).map((m) => ({ id: m.id, name: m.name, dailyTarget: m.dailyTarget })),
      compliance: complianceCheck(q),
      maxAttempts: q.retryRules.maxAttempts,
      createdAt: q.createdAt.toISOString(),
    };
  });
}

export interface QueueItemRow {
  id: string;
  name: string;
  leadCode: string | null;
  maskedPhone: string;
  status: string;
  attempts: number;
  assignee: string | null;
  lastOutcome: string | null;
  nextAttemptAt: string | null;
}

export async function queueItems(tx: Tx, queueId: string, limit = 200): Promise<QueueItemRow[]> {
  const rows = await tx
    .select({
      id: callQueueItems.id,
      name: contacts.fullName,
      leadCode: leads.code,
      phone: callQueueItems.phone,
      status: callQueueItems.status,
      attempts: callQueueItems.attempts,
      assignee: users.fullName,
      lastOutcome: dispositions.label,
      nextAttemptAt: callQueueItems.nextAttemptAt,
    })
    .from(callQueueItems)
    .leftJoin(contacts, eq(contacts.id, callQueueItems.contactId))
    .leftJoin(leads, eq(leads.id, callQueueItems.leadId))
    .leftJoin(users, eq(users.id, callQueueItems.assignedUserId))
    .leftJoin(dispositions, eq(dispositions.id, callQueueItems.lastDispositionId))
    .where(and(eq(callQueueItems.queueId, queueId), isNull(callQueueItems.deletedAt)))
    .orderBy(sql`case ${callQueueItems.status} when 'in_progress' then 0 when 'pending' then 1 else 2 end`, desc(callQueueItems.priority), asc(callQueueItems.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    name: r.name ?? 'Uploaded number',
    leadCode: r.leadCode,
    maskedPhone: maskPhone(r.phone) ?? 'Hidden',
    status: r.status,
    attempts: r.attempts,
    assignee: r.assignee,
    lastOutcome: r.lastOutcome,
    nextAttemptAt: r.nextAttemptAt?.toISOString() ?? null,
  }));
}

/** Options for the builder. */
export async function builderOptions(tx: Tx) {
  const [people, camps, scripts] = await Promise.all([
    tx.execute<{ id: string; name: string; role: string }>(sql`
      select u.id, u.full_name as name, r.key as role from users u join roles r on r.id = u.role_id
      where u.deleted_at is null and u.is_active and r.key in ('caller', 'agent', 'sales_manager')
      order by case r.key when 'caller' then 0 when 'agent' then 1 else 2 end, u.full_name`),
    tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(isNull(campaigns.deletedAt)).orderBy(asc(campaigns.name)),
    tx.select({ id: callScripts.id, name: callScripts.name }).from(callScripts).where(and(isNull(callScripts.deletedAt), eq(callScripts.isActive, true))).orderBy(asc(callScripts.name)),
  ]);
  return { people: [...people], campaigns: camps, scripts };
}

export async function listAllDispositions(tx: Tx) {
  return tx.select().from(dispositions).where(isNull(dispositions.deletedAt)).orderBy(asc(dispositions.position), asc(dispositions.label));
}
