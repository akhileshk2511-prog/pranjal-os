// Queue engine (server, transaction scoped): claim, release and complete items, DND scrub, stats.
// Lane D's dialer calls claimNextItem / releaseItem through the actions in ./actions; setDisposition
// (modules/calls) calls completeItem.
import 'server-only';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { callQueueItems, callQueues, contacts, leads, suppressionList } from '@/db/schema';
import { maskPhone } from '@/lib/rbac';
import { phoneDigits } from '@/modules/calls/service';
import { mockDndRegistered, nextAttempt, type DispositionLike, type NextAttempt } from './service';

/** How long a preview lock holds before another caller may take the item. */
export const LOCK_MINUTES = 10;

export interface ClaimedItem {
  itemId: string;
  queueId: string;
  leadId: string | null;
  leadCode: string | null;
  contactId: string | null;
  name: string;
  /** Always masked. The raw number never leaves the server. */
  maskedPhone: string;
  attempts: number;
  priority: number;
  lastDispositionId: string | null;
  nextAttemptAt: string | null;
}

/**
 * Locks and returns the next dialable item for a caller, or null when nothing is due. Items assigned to the
 * caller come first, then unassigned ones; FOR UPDATE SKIP LOCKED keeps two callers off the same item.
 */
export async function claimNextItem(tx: Tx, input: { queueId: string; userId: string; now?: Date }): Promise<ClaimedItem | null> {
  const now = input.now ?? new Date();
  const [q] = await tx.select({ status: callQueues.status }).from(callQueues).where(and(eq(callQueues.id, input.queueId), isNull(callQueues.deletedAt))).limit(1);
  if (!q || q.status !== 'active') return null;
  const staleBefore = new Date(now.getTime() - LOCK_MINUTES * 60_000).toISOString();
  const nowIso = now.toISOString();
  const rows = await tx.execute<{ id: string }>(sql`
    select id from call_queue_items
    where queue_id = ${input.queueId} and deleted_at is null
      and (
        (status = 'pending' and (next_attempt_at is null or next_attempt_at <= ${nowIso}::timestamptz))
        or (status = 'in_progress' and (locked_by = ${input.userId} or locked_at is null or locked_at < ${staleBefore}::timestamptz))
      )
      and (assigned_user_id is null or assigned_user_id = ${input.userId})
    order by (locked_by = ${input.userId}) desc nulls last, (assigned_user_id = ${input.userId}) desc nulls last,
      priority desc, next_attempt_at asc nulls first, created_at asc
    limit 1
    for update skip locked`);
  const id = rows[0]?.id;
  if (!id) return null;
  await tx.update(callQueueItems).set({ status: 'in_progress', lockedBy: input.userId, lockedAt: now }).where(eq(callQueueItems.id, id));
  return loadItem(tx, id);
}

export async function loadItem(tx: Tx, itemId: string): Promise<ClaimedItem | null> {
  const [r] = await tx
    .select({
      itemId: callQueueItems.id,
      queueId: callQueueItems.queueId,
      leadId: callQueueItems.leadId,
      leadCode: leads.code,
      contactId: callQueueItems.contactId,
      name: contacts.fullName,
      phone: callQueueItems.phone,
      attempts: callQueueItems.attempts,
      priority: callQueueItems.priority,
      lastDispositionId: callQueueItems.lastDispositionId,
      nextAttemptAt: callQueueItems.nextAttemptAt,
    })
    .from(callQueueItems)
    .leftJoin(leads, eq(leads.id, callQueueItems.leadId))
    .leftJoin(contacts, eq(contacts.id, callQueueItems.contactId))
    .where(eq(callQueueItems.id, itemId))
    .limit(1);
  if (!r) return null;
  return {
    itemId: r.itemId,
    queueId: r.queueId,
    leadId: r.leadId,
    leadCode: r.leadCode,
    contactId: r.contactId,
    name: r.name ?? 'Unknown caller',
    maskedPhone: maskPhone(r.phone) ?? 'Hidden',
    attempts: r.attempts,
    priority: r.priority,
    lastDispositionId: r.lastDispositionId,
    nextAttemptAt: r.nextAttemptAt?.toISOString() ?? null,
  };
}

/** Unlock an item without an outcome (skip, or the caller left). skip=true takes it out of the list. */
export async function releaseItem(tx: Tx, input: { itemId: string; userId: string; skip?: boolean }): Promise<void> {
  await tx
    .update(callQueueItems)
    .set({ status: input.skip ? 'skipped' : 'pending', lockedBy: null, lockedAt: null })
    .where(and(eq(callQueueItems.id, input.itemId), or2(input.userId)));
  if (input.skip) await refreshStats(tx, await queueOf(tx, input.itemId));
}

function or2(userId: string) {
  return sql`(${callQueueItems.lockedBy} is null or ${callQueueItems.lockedBy} = ${userId})`;
}

async function queueOf(tx: Tx, itemId: string): Promise<string> {
  const [r] = await tx.select({ q: callQueueItems.queueId }).from(callQueueItems).where(eq(callQueueItems.id, itemId)).limit(1);
  return r!.q;
}

/** Record an attempt on an item when a call starts. */
export async function markAttempt(tx: Tx, itemId: string, userId: string, now = new Date()): Promise<void> {
  await tx
    .update(callQueueItems)
    .set({ attempts: sql`${callQueueItems.attempts} + 1`, lastAttemptAt: now, status: 'in_progress', lockedBy: userId, lockedAt: now })
    .where(eq(callQueueItems.id, itemId));
}

/** Apply a disposition to a queue item using the queue's retry rules. */
export async function completeItem(
  tx: Tx,
  input: { itemId: string; userId: string; disposition: DispositionLike & { id: string }; followUpAt?: Date | null; connected: boolean; now?: Date },
): Promise<NextAttempt> {
  const now = input.now ?? new Date();
  const [it] = await tx
    .select({ attempts: callQueueItems.attempts, queueId: callQueueItems.queueId, rules: callQueues.retryRules })
    .from(callQueueItems)
    .innerJoin(callQueues, eq(callQueues.id, callQueueItems.queueId))
    .where(eq(callQueueItems.id, input.itemId))
    .limit(1);
  if (!it) throw new Error('Queue item not found');
  const plan = nextAttempt({ attempts: Math.max(1, it.attempts), disposition: input.disposition, followUpAt: input.followUpAt ?? null }, it.rules, now);
  await tx
    .update(callQueueItems)
    .set({
      status: plan.status,
      nextAttemptAt: plan.nextAttemptAt,
      lastDispositionId: input.disposition.id,
      lockedBy: null,
      lockedAt: null,
      ...(plan.keepWithCaller ? { assignedUserId: input.userId } : {}),
    })
    .where(eq(callQueueItems.id, input.itemId));
  await refreshStats(tx, it.queueId, input.connected ? 1 : 0);
  return plan;
}

/** Recount queue stats; connectsDelta adds to the running connects counter. Completes a queue with nothing left. */
export async function refreshStats(tx: Tx, queueId: string, connectsDelta = 0): Promise<void> {
  const counts = await tx
    .select({ status: callQueueItems.status, n: sql<number>`count(*)::int` })
    .from(callQueueItems)
    .where(and(eq(callQueueItems.queueId, queueId), isNull(callQueueItems.deletedAt)))
    .groupBy(callQueueItems.status);
  const by = Object.fromEntries(counts.map((c) => [c.status, Number(c.n)])) as Record<string, number>;
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  const done = (by.done ?? 0) + (by.skipped ?? 0) + (by.dnd_blocked ?? 0) + (by.max_attempts ?? 0);
  await tx
    .update(callQueues)
    .set({
      stats: sql`jsonb_build_object('total', ${total}::int, 'done', ${done}::int, 'connects', coalesce((${callQueues.stats}->>'connects')::int, 0) + ${connectsDelta}::int)`,
      status: sql`case when ${callQueues.status} = 'active' and ${total}::int > 0 and ${done}::int >= ${total}::int then 'completed'::queue_status else ${callQueues.status} end`,
    })
    .where(eq(callQueues.id, queueId));
}

/**
 * DND scrub: the mock NCPR registry plus the org's own suppression list. Blocked items move to dnd_blocked.
 * Returns how many items were blocked.
 */
export async function scrubQueue(tx: Tx, queueId: string): Promise<{ checked: number; blocked: number }> {
  const items = await tx
    .select({ id: callQueueItems.id, phone: callQueueItems.phone })
    .from(callQueueItems)
    .where(and(eq(callQueueItems.queueId, queueId), inArray(callQueueItems.status, ['pending', 'in_progress']), isNull(callQueueItems.deletedAt)));
  const suppressed = await tx
    .select({ value: suppressionList.value })
    .from(suppressionList)
    .where(and(isNull(suppressionList.deletedAt), isNull(suppressionList.channel)));
  const blockedSet = new Set(suppressed.map((s) => phoneDigits(s.value)));
  const blocked = items.filter((i) => mockDndRegistered(i.phone) || blockedSet.has(phoneDigits(i.phone))).map((i) => i.id);
  if (blocked.length) await tx.update(callQueueItems).set({ status: 'dnd_blocked', lockedBy: null, lockedAt: null }).where(inArray(callQueueItems.id, blocked));
  await tx.update(callQueues).set({ dndScrub: 'done' }).where(eq(callQueues.id, queueId));
  await refreshStats(tx, queueId);
  return { checked: items.length, blocked: blocked.length };
}
