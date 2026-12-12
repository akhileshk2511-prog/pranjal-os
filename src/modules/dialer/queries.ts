// Server reads and claims for the calling floor. Every function runs inside withOrg (RLS scoped).
import 'server-only';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { pgUuidArray } from './pg';
import { callQueues, dispositions } from '@/db/schema';
import { maskPhone } from '@/lib/format';
import { withinCallingHours } from '@/modules/call-queues/service';
import { DEFAULT_DISPOSITIONS, type DispositionDTO } from './dispositions';
import type { DialerMode } from './machine';
import type { ClaimResult, DialerLead, Interaction, QueueCard } from './types';

/** Locks older than this are treated as abandoned (closed tab, crash). */
export const LOCK_MINUTES = 10;

/** Seeds the default 1 to 9 dispositions for an org that has none. Idempotent. */
export async function ensureDispositions(tx: Tx, orgId: string): Promise<void> {
  const [any] = await tx.select({ id: dispositions.id }).from(dispositions).where(isNull(dispositions.deletedAt)).limit(1);
  if (any) return;
  await tx
    .insert(dispositions)
    .values(DEFAULT_DISPOSITIONS.map((d, i) => ({ ...d, organisationId: orgId, position: i })))
    .onConflictDoNothing();
}

export async function listDispositions(tx: Tx): Promise<DispositionDTO[]> {
  const rows = await tx
    .select()
    .from(dispositions)
    .where(and(eq(dispositions.isActive, true), isNull(dispositions.deletedAt)))
    .orderBy(asc(dispositions.position));
  return rows.map((r) => ({
    id: r.id,
    key: r.key,
    label: r.label,
    category: r.category,
    hotkey: r.hotkey ?? '',
    requiresFollowUp: r.requiresFollowUp,
    endsQueueItem: r.endsQueueItem,
    retryAfterMinutes: r.retryAfterMinutes,
  }));
}

/** Queues the caller can work: active or paused, where they are a member or the queue has no members yet. */
export async function myQueues(tx: Tx, userId: string): Promise<QueueCard[]> {
  const rows = await tx.execute<{
    id: string; name: string; mode: string; status: string; list_kind: string; total: number; done: number; due_now: number; my_callbacks: number; daily_target: number | null;
  }>(sql`
    select q.id, q.name, q.mode::text, q.status::text, q.list_kind::text,
      count(i.id)::int as total,
      count(i.id) filter (where i.status in ('done','skipped','dnd_blocked','max_attempts') or (i.status = 'pending' and i.attempts > 0))::int as done,
      count(i.id) filter (where i.status = 'pending' and (i.next_attempt_at is null or i.next_attempt_at <= now())
        and (i.assigned_user_id is null or i.assigned_user_id = ${userId}::uuid))::int as due_now,
      count(i.id) filter (where i.status = 'pending' and i.assigned_user_id = ${userId}::uuid and i.next_attempt_at is not null)::int as my_callbacks,
      (select m.daily_target from call_queue_members m where m.queue_id = q.id and m.user_id = ${userId}::uuid and m.deleted_at is null limit 1) as daily_target
    from call_queues q
    left join call_queue_items i on i.queue_id = q.id and i.deleted_at is null
    where q.deleted_at is null and q.status in ('active', 'paused')
      and (exists (select 1 from call_queue_members m where m.queue_id = q.id and m.user_id = ${userId}::uuid and m.deleted_at is null)
        or not exists (select 1 from call_queue_members m where m.queue_id = q.id and m.deleted_at is null))
    group by q.id
    order by q.status, q.name`);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    mode: r.mode as QueueCard['mode'],
    status: r.status,
    listKind: r.list_kind as QueueCard['listKind'],
    total: Number(r.total),
    done: Number(r.done),
    dueNow: Number(r.due_now),
    myCallbacks: Number(r.my_callbacks),
    dailyTarget: r.daily_target === null ? null : Number(r.daily_target),
  }));
}

export async function queueHeader(tx: Tx, queueId: string) {
  const [q] = await tx
    .select({ id: callQueues.id, name: callQueues.name, mode: callQueues.mode, listKind: callQueues.listKind, status: callQueues.status, callingHours: callQueues.callingHours, callerIdNumber: callQueues.callerIdNumber, retryRules: callQueues.retryRules })
    .from(callQueues)
    .where(and(eq(callQueues.id, queueId), isNull(callQueues.deletedAt)))
    .limit(1);
  if (!q) return null;
  const mode: DialerMode = q.mode === 'power' ? 'power' : 'preview';
  // TRAI calling hours bind promotional (cold) lists; enquired leads asked to be called.
  const callingHoursOk = q.listKind === 'enquired' || withinCallingHours(q.callingHours, new Date());
  return { ...q, mode, callingHoursOk };
}

export async function queueCounts(tx: Tx, queueId: string): Promise<{ total: number; done: number }> {
  const [r] = await tx.execute<{ total: number; done: number }>(sql`
    select count(*)::int as total,
      count(*) filter (where status in ('done','skipped','dnd_blocked','max_attempts') or (status = 'pending' and attempts > 0))::int as done
    from call_queue_items where queue_id = ${queueId}::uuid and deleted_at is null`);
  return { total: Number(r?.total ?? 0), done: Number(r?.done ?? 0) };
}

/**
 * Atomically locks the next callable item for this caller and returns it with its lead context.
 * Order: my scheduled callbacks that are due, then priority, then oldest retry, then insertion order.
 * SKIP LOCKED keeps two callers on the same queue from ever getting the same lead.
 */
export async function claimNext(tx: Tx, userId: string, queueId: string, exclude: string[] = []): Promise<ClaimResult> {
  const ex = exclude.length ? exclude : ['00000000-0000-0000-0000-000000000000'];
  const claimed = await tx.execute<{ id: string }>(sql`
    update call_queue_items set locked_by = ${userId}::uuid, locked_at = now(), status = 'in_progress', updated_at = now()
    where id = (
      select i.id from call_queue_items i
      where i.queue_id = ${queueId}::uuid and i.deleted_at is null
        and i.id <> all(${pgUuidArray(ex)}::uuid[])
        and (
          (i.status = 'pending' and (i.next_attempt_at is null or i.next_attempt_at <= now())
            and (i.assigned_user_id is null or i.assigned_user_id = ${userId}::uuid)
            and (i.locked_by is null or i.locked_by = ${userId}::uuid or i.locked_at < now() - make_interval(mins => ${LOCK_MINUTES})))
          or (i.status = 'in_progress' and (i.locked_by = ${userId}::uuid or i.locked_at < now() - make_interval(mins => ${LOCK_MINUTES})))
        )
      order by (i.assigned_user_id is not null) desc, i.priority desc, i.next_attempt_at asc nulls last, i.created_at asc, i.id
      for update skip locked
      limit 1
    )
    returning id`);
  const counts = await queueCounts(tx, queueId);
  const id = claimed[0]?.id;
  if (!id) return { item: null, ...counts };
  return { item: await itemContext(tx, id), ...counts };
}

/** Lead context for the call screen: one query for the card, one for the last five interactions. */
export async function itemContext(tx: Tx, itemId: string): Promise<DialerLead | null> {
  const rows = await tx.execute<{
    item_id: string; attempts: number; phone: string; lead_id: string | null; contact_id: string | null; code: string | null; full_name: string | null; first_name: string | null;
    stage_id: string | null; stage_name: string | null; pipeline_id: string | null; version: number | null; temperature: string | null; intent: string | null; source_name: string | null;
    bhk_min: string | null; bhk_max: string | null; budget_max_paise: string | null; rent_max_paise: string | null; locality_notes: string | null; micro_markets: string[] | null;
    possession: string | null; furnishing: string[] | null; next_follow_up_at: string | null; last_disposition: string | null;
  }>(sql`
    select i.id as item_id, i.attempts, i.phone, coalesce(i.lead_id, null) as lead_id, coalesce(i.contact_id, l.contact_id) as contact_id,
      l.code, c.full_name, c.first_name, l.stage_id, s.name as stage_name, l.pipeline_id, l.version, l.temperature::text, l.intent::text,
      ls.name as source_name, l.bhk_min, l.bhk_max, l.budget_max_paise, l.rent_max_paise, l.locality_notes,
      (select array_agg(mm.name order by mm.name) from micro_markets mm where mm.id = any(l.micro_market_ids)) as micro_markets,
      l.possession::text, l.furnishing::text[] as furnishing, l.next_follow_up_at, d.label as last_disposition
    from call_queue_items i
    left join leads l on l.id = i.lead_id
    left join contacts c on c.id = coalesce(i.contact_id, l.contact_id)
    left join stages s on s.id = l.stage_id
    left join lead_sources ls on ls.id = l.source_id
    left join dispositions d on d.id = i.last_disposition_id
    where i.id = ${itemId}::uuid`);
  const r = rows[0];
  if (!r) return null;
  const interactions: Interaction[] = r.lead_id
    ? (
        await tx.execute<{ id: string; type: string; title: string; body: string | null; occurred_at: string; actor_name: string | null }>(sql`
          select a.id, a.type::text, a.title, a.body, a.occurred_at, u.full_name as actor_name
          from activities a left join users u on u.id = a.actor_user_id
          where a.lead_id = ${r.lead_id}::uuid and a.type <> 'system'
          order by a.occurred_at desc limit 5`)
      ).map((a) => ({ id: a.id, type: a.type, title: a.title, body: a.body, occurredAt: new Date(a.occurred_at).toISOString(), actorName: a.actor_name }))
    : [];
  const name = r.full_name ?? 'Unknown caller';
  const num = (v: string | null) => (v === null ? null : Number(v));
  return {
    itemId: r.item_id,
    attempts: Number(r.attempts),
    leadId: r.lead_id,
    contactId: r.contact_id,
    code: r.code,
    name,
    firstName: r.first_name ?? name.split(' ')[0] ?? name,
    phoneMasked: maskPhone(r.phone),
    stageId: r.stage_id,
    stageName: r.stage_name,
    pipelineId: r.pipeline_id,
    version: r.version ?? 1,
    temperature: (r.temperature as DialerLead['temperature']) ?? null,
    intent: r.intent,
    sourceName: r.source_name,
    bhkMin: num(r.bhk_min),
    bhkMax: num(r.bhk_max),
    budgetMaxPaise: num(r.budget_max_paise),
    rentMaxPaise: num(r.rent_max_paise),
    localities: r.locality_notes,
    microMarkets: r.micro_markets ?? [],
    possession: r.possession,
    furnishing: r.furnishing ?? [],
    nextFollowUpAt: r.next_follow_up_at ? new Date(r.next_follow_up_at).toISOString() : null,
    lastDisposition: r.last_disposition,
    interactions,
  };
}

/** Releases every lock this caller holds on a queue (session stop, tab close). */
export async function releaseMyLocks(tx: Tx, userId: string, queueId: string): Promise<number> {
  const rows = await tx.execute<{ id: string }>(sql`
    update call_queue_items set locked_by = null, locked_at = null, status = 'pending', updated_at = now()
    where queue_id = ${queueId}::uuid and locked_by = ${userId}::uuid and status = 'in_progress'
    returning id`);
  return rows.length;
}
