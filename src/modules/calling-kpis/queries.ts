import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { pgUuidArray } from '@/modules/dialer/pg';
import { badgesFor, computeKpis, rankCallers, streakDays, targetProgress, type CallbackFact, type CallerKpis, type CallFact, type TargetProgress, type Badge } from './service';

/** Start of today in IST as a timestamptz-friendly ISO string. */
export function istDayStart(now: Date = new Date()): Date {
  const IST = 330 * 60_000;
  const l = new Date(now.getTime() + IST);
  return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - IST);
}

export const DEFAULT_TARGETS = { dials: 80, connects: 25, talkMinutes: 60, visits: 2 } as const;

export interface CallerToday {
  userId: string;
  name: string;
  avatarUrl: string | null;
  availability: string;
  onCallSince: string | null;
  onCallWith: string | null;
  kpis: CallerKpis;
  targets: TargetProgress[];
  streak: number;
  badges: Badge[];
}

async function callFacts(tx: Tx, since: Date, userIds: string[] | null): Promise<CallFact[]> {
  const sinceIso = since.toISOString();
  const rows = await tx.execute<{
    user_id: string; started_at: string; answered: boolean; talk: number; dur: number; category: string | null; first_contact: number | null; visit: boolean;
  }>(sql`
    select c.user_id, c.started_at, (c.answered_at is not null) as answered,
      coalesce(c.talk_seconds, 0)::int as talk, coalesce(c.duration_seconds, 0)::int as dur,
      d.category::text as category,
      case when l.first_contacted_at is not null and abs(extract(epoch from (l.first_contacted_at - c.started_at))) < 5
           then extract(epoch from (c.started_at - l.created_at))::int end as first_contact,
      exists (select 1 from visits v where v.lead_id = c.lead_id and v.created_by = c.user_id and v.created_at >= ${sinceIso}::timestamptz and v.deleted_at is null) as visit
    from calls c
    left join dispositions d on d.id = c.disposition_id
    left join leads l on l.id = c.lead_id
    where c.deleted_at is null and c.direction = 'outbound' and c.started_at >= ${sinceIso}::timestamptz
      and c.user_id is not null ${userIds ? sql`and c.user_id = any(${pgUuidArray(userIds)}::uuid[])` : sql``}`);
  return rows.map((r) => ({
    userId: r.user_id,
    startedAt: new Date(r.started_at),
    answered: r.answered,
    talkSeconds: Number(r.talk),
    durationSeconds: Number(r.dur),
    dispositionCategory: r.category,
    firstContactSeconds: r.first_contact === null ? null : Number(r.first_contact),
    ledToVisit: r.visit,
  }));
}

async function callbackFacts(tx: Tx, since: Date, until: Date): Promise<CallbackFact[]> {
  const rows = await tx.execute<{ user_id: string; due_at: string; called_at: string | null }>(sql`
    select t.assignee_id as user_id, t.due_at,
      (select min(c.started_at) from calls c where c.lead_id = t.lead_id and c.user_id = t.assignee_id and c.started_at >= t.created_at and c.deleted_at is null) as called_at
    from tasks t
    where t.type = 'callback' and t.deleted_at is null and t.due_at >= ${since.toISOString()}::timestamptz and t.due_at < ${until.toISOString()}::timestamptz`);
  return rows.map((r) => ({ userId: r.user_id, dueAt: new Date(r.due_at), calledAt: r.called_at ? new Date(r.called_at) : null }));
}

async function dailyDials(tx: Tx, userIds: string[], days: number, now: Date): Promise<Record<string, Record<string, number>>> {
  const since = new Date(istDayStart(now).getTime() - days * 86_400_000);
  const rows = await tx.execute<{ user_id: string; day: string; n: number }>(sql`
    select user_id, to_char((started_at at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as day, count(*)::int as n
    from calls where deleted_at is null and direction = 'outbound' and started_at >= ${since.toISOString()}::timestamptz
      and user_id = any(${pgUuidArray(userIds)}::uuid[])
    group by 1, 2`);
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r.user_id] ??= {})[r.day] = Number(r.n);
  return out;
}

async function userTargets(tx: Tx, userIds: string[]): Promise<Record<string, Partial<Record<TargetProgress['metric'], number>>>> {
  const rows = await tx.execute<{ user_id: string; metric: string; value: number }>(sql`
    select distinct on (user_id, metric) user_id, metric::text, value::float8 as value
    from targets where period = 'daily' and deleted_at is null and user_id = any(${pgUuidArray(userIds)}::uuid[])
      and period_start <= (now() at time zone 'Asia/Kolkata')::date
    order by user_id, metric, period_start desc`);
  const map: Record<string, TargetProgress['metric']> = { dials: 'dials', connects: 'connects', talk_minutes: 'talkMinutes', visits: 'visits' };
  const out: Record<string, Partial<Record<TargetProgress['metric'], number>>> = {};
  for (const r of rows) {
    const m = map[r.metric];
    if (m) (out[r.user_id] ??= {})[m] = Number(r.value);
  }
  return out;
}

/** Everyone who calls: callers plus anyone with a call today or a queue membership. */
export async function floorToday(tx: Tx, now: Date = new Date(), onlyUserId?: string): Promise<CallerToday[]> {
  const start = istDayStart(now);
  const end = new Date(start.getTime() + 86_400_000);
  const people = await tx.execute<{ id: string; full_name: string; avatar_url: string | null; availability: string; on_call_since: string | null; on_call_with: string | null }>(sql`
    select u.id, u.full_name, u.avatar_url, u.availability::text,
      live.started_at as on_call_since, live.name as on_call_with
    from users u
    join roles r on r.id = u.role_id
    left join lateral (
      select c.started_at, coalesce(ct.full_name, 'Unknown') as name from calls c
      left join contacts ct on ct.id = c.contact_id
      where c.user_id = u.id and c.status in ('queued', 'ringing', 'in_progress') and c.deleted_at is null
        and c.started_at > now() - interval '2 hours'
      order by c.started_at desc limit 1
    ) live on true
    where u.deleted_at is null and u.is_active
      ${onlyUserId ? sql`and u.id = ${onlyUserId}` : sql`and (r.key = 'caller' or exists (select 1 from call_queue_members m where m.user_id = u.id and m.deleted_at is null)
        or exists (select 1 from calls c where c.user_id = u.id and c.started_at >= ${start.toISOString()}::timestamptz))`}
    order by u.full_name`);
  const ids = people.map((p) => p.id);
  if (ids.length === 0) return [];
  const [facts, cbs, daily, tg] = await Promise.all([callFacts(tx, start, ids), callbackFacts(tx, start, end), dailyDials(tx, ids, 60, now), userTargets(tx, ids)]);
  return people.map((p) => {
    const kpis = computeKpis(p.id, facts, cbs);
    const t = { ...DEFAULT_TARGETS, ...(tg[p.id] ?? {}) };
    const streak = streakDays(daily[p.id] ?? {}, t.dials, now);
    return {
      userId: p.id,
      name: p.full_name,
      avatarUrl: p.avatar_url,
      availability: p.availability,
      onCallSince: p.on_call_since ? new Date(p.on_call_since).toISOString() : null,
      onCallWith: p.on_call_with,
      kpis,
      targets: targetProgress(kpis, t),
      streak,
      badges: badgesFor(kpis, streak),
    };
  });
}

export interface QueueProgress {
  id: string;
  name: string;
  mode: string;
  status: string;
  total: number;
  done: number;
  pending: number;
}

export async function queueProgress(tx: Tx): Promise<QueueProgress[]> {
  const rows = await tx.execute<{ id: string; name: string; mode: string; status: string; total: number; done: number; pending: number }>(sql`
    select q.id, q.name, q.mode::text, q.status::text,
      count(i.id)::int as total,
      count(i.id) filter (where i.status in ('done', 'skipped', 'dnd_blocked', 'max_attempts') or (i.status = 'pending' and i.attempts > 0))::int as done,
      count(i.id) filter (where i.status = 'pending' and i.attempts = 0)::int as pending
    from call_queues q left join call_queue_items i on i.queue_id = q.id and i.deleted_at is null
    where q.deleted_at is null and q.status in ('active', 'paused')
    group by q.id order by q.name`);
  return rows.map((r) => ({ ...r, total: Number(r.total), done: Number(r.done), pending: Number(r.pending) }));
}

export function leaderboard(floor: CallerToday[]) {
  return rankCallers(floor.map((f) => f.kpis)).map((k) => {
    const p = floor.find((f) => f.userId === k.userId)!;
    return { ...k, name: p.name, avatarUrl: p.avatarUrl, streak: p.streak };
  });
}
