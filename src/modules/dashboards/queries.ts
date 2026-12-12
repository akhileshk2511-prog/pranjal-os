// Server side of the dashboard framework: loads tile values (rollups in one query, live "now" tiles in parallel)
// and the drill-down tables behind tiles. Every query runs in withOrg (RLS) and inside the viewer's data scope.
import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { can } from '@/lib/rbac';
import { formatDate, formatINR, formatTime } from '@/lib/format';
import { ensureFresh } from '@/modules/rollups';
import { DASHBOARDS, TILES } from './catalog';
import { formatDuration } from './format';
import { bucket, indexFacts, ratio, ratioSeries, series, total, type DayFact, type FactIndex } from './metrics';
import { addDays, istDate, type DateRange, type PeriodRange } from './period';
import { scopeOn } from './scope';
import type { BarItem, DashboardData, DashboardKey, DrillTable, TileData, TileDef, TileValue } from './types';

const NIL = '00000000-0000-0000-0000-000000000000';
/** Refresh rollups on page load only when they are this stale; the worker keeps them within about a minute. */
const PAGE_MAX_AGE_S = 300;
const DRILL_LIMIT = 200;

type Ctx = { session: Session; period: PeriodRange };
const run = <T,>(s: Session, fn: (tx: Tx) => Promise<T>) => withOrg({ orgId: s.orgId, userId: s.userId }, fn);
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

function textArray(items: readonly string[]): string {
  for (const i of items) if (!/^[a-z_]+$/.test(i)) throw new Error('Bad metric');
  return `{${items.join(',')}}`;
}

function istDay(col: string): SQL {
  return sql.raw(`(${col} at time zone 'Asia/Kolkata')::date`);
}

function inRange(col: string, r: DateRange): SQL {
  return sql`${istDay(col)} between ${r.from}::date and ${r.to}::date`;
}

/** Tiles this viewer may see (module view permission). */
export function visibleTiles(session: Session, keys: string[]): TileDef[] {
  return keys.map((k) => TILES[k]).filter((d): d is TileDef => !!d && can(session, d.module, 'view'));
}

// ---------------------------------------------------------------- rollup facts

async function loadFacts(tx: Tx, session: Session, metrics: string[], r: DateRange): Promise<FactIndex> {
  if (!metrics.length) return new Map();
  const rows = await tx.execute<{ metric: string; day: string; value: number }>(sql`
    select metric, day::text as day, sum(value)::float8 as value
    from rollup_daily
    where metric = any(${textArray(metrics)}::text[]) and day between ${r.from}::date and ${r.to}::date
      and ${scopeOn(session, 'dashboards', 'user_id')}
    group by 1, 2`);
  return indexFacts(rows.map((x): DayFact => ({ metric: x.metric, day: x.day, value: num(x.value) })));
}

async function groupedFacts(tx: Tx, session: Session, metric: string, by: 'user' | 'source', r: DateRange): Promise<BarItem[]> {
  const rows =
    by === 'user'
      ? await tx.execute<{ id: string | null; label: string | null; value: number }>(sql`
          select f.user_id::text as id, u.full_name as label, sum(f.value)::float8 as value
          from rollup_daily f left join users u on u.id = f.user_id
          where f.metric = ${metric} and f.day between ${r.from}::date and ${r.to}::date and f.user_id is not null
            and ${scopeOn(session, 'dashboards', 'f.user_id')}
          group by 1, 2 having sum(f.value) > 0 order by 3 desc limit 10`)
      : await tx.execute<{ id: string | null; label: string | null; value: number }>(sql`
          select f.source_id::text as id, s.name as label, sum(f.value)::float8 as value
          from rollup_daily f left join lead_sources s on s.id = f.source_id
          where f.metric = ${metric} and f.day between ${r.from}::date and ${r.to}::date
            and ${scopeOn(session, 'dashboards', 'f.user_id')}
          group by 1, 2 having sum(f.value) > 0 order by 3 desc`);
  const items = rows.map((x) => ({ key: x.id ?? NIL, label: x.label ?? (by === 'user' ? 'Unassigned' : 'Unknown source'), value: num(x.value) }));
  if (by === 'source' && items.length > 8) {
    const rest = items.slice(7).reduce((a, b) => a + b.value, 0);
    return [...items.slice(0, 7), { key: 'other', label: 'Other sources', value: rest }];
  }
  return items;
}

/** KPI from rollup facts: current, previous and a sparkline. */
function kpiFrom(p: PeriodRange, cur: (r: DateRange) => number | null, spark: (number | null)[], mode: 'sum' | 'mean' = 'sum'): TileValue {
  return { kind: 'kpi', value: cur(p), previous: cur(p.previous), spark: p.days > 1 ? bucket(spark, 30, mode) : undefined };
}

function rollupTile(def: TileDef, idx: FactIndex, p: PeriodRange): TileValue | null {
  const t = (m: string) => (r: DateRange) => total(idx, m, r);
  const s = (m: string) => series(idx, m, p);
  switch (def.key) {
    case 'leads_new': return kpiFrom(p, t('leads_new'), s('leads_new'));
    case 'leads_won': return kpiFrom(p, t('leads_won'), s('leads_won'));
    case 'sla_breaches': return kpiFrom(p, t('leads_sla_breached'), s('leads_sla_breached'));
    case 'win_rate': return kpiFrom(p, (r) => ratio(total(idx, 'leads_won', r), total(idx, 'leads_new', r), 100), ratioSeries(idx, 'leads_won', 'leads_new', p, 100), 'mean');
    case 'first_response': return kpiFrom(p, (r) => ratio(total(idx, 'first_contact_sec', r), total(idx, 'first_contact_n', r)), ratioSeries(idx, 'first_contact_sec', 'first_contact_n', p), 'mean');
    case 'calls_out': return kpiFrom(p, t('calls_out'), s('calls_out'));
    case 'connect_rate': return kpiFrom(p, (r) => ratio(total(idx, 'calls_connected', r), total(idx, 'calls_out', r), 100), ratioSeries(idx, 'calls_connected', 'calls_out', p, 100), 'mean');
    case 'talk_time': return kpiFrom(p, t('talk_sec'), s('talk_sec'));
    case 'calls_missed': return kpiFrom(p, t('calls_missed'), s('calls_missed'));
    case 'visits_booked': return kpiFrom(p, t('visits_booked'), s('visits_booked'));
    case 'visits_done': return kpiFrom(p, t('visits_done'), s('visits_done'));
    case 'no_show_rate': {
      const rate = (r: DateRange) => {
        const ns = total(idx, 'visits_no_show', r);
        return ratio(ns, ns + total(idx, 'visits_done', r), 100);
      };
      return kpiFrom(p, rate, [], 'mean');
    }
    case 'walk_ins': return kpiFrom(p, t('walk_ins'), s('walk_ins'));
    case 'deals_won': return kpiFrom(p, t('deals_won'), s('deals_won'));
    case 'deal_value': return kpiFrom(p, t('deal_value_paise'), s('deal_value_paise'));
    case 'bookings': return kpiFrom(p, t('bookings'), s('bookings'));
    case 'booking_value': return kpiFrom(p, t('booking_value_paise'), s('booking_value_paise'));
    case 'leases_started': return kpiFrom(p, t('leases_started'), s('leases_started'));
    case 'listings_new': return kpiFrom(p, t('listings_new'), s('listings_new'));
    case 'brokerage': return kpiFrom(p, t('brokerage_paise'), s('brokerage_paise'));
    case 'collections': return kpiFrom(p, t('collections_paise'), s('collections_paise'));
    case 'ad_spend': return kpiFrom(p, t('ad_spend_paise'), s('ad_spend_paise'));
    case 'cost_per_lead': return kpiFrom(p, (r) => ratio(total(idx, 'ad_spend_paise', r), total(idx, 'leads_new', r)), [], 'mean');
    case 'cost_per_visit': return kpiFrom(p, (r) => ratio(total(idx, 'ad_spend_paise', r), total(idx, 'visits_done', r)), [], 'mean');
    case 'tasks_done': return kpiFrom(p, t('tasks_done'), s('tasks_done'));
    default: return null;
  }
}

// ---------------------------------------------------------------- live ("now") and grouped tiles

async function liveTile(def: TileDef, { session, period }: Ctx): Promise<TileValue> {
  const today = istDate();
  switch (def.key) {
    case 'leads_by_source':
      return { kind: 'bars', items: await run(session, (tx) => groupedFacts(tx, session, 'leads_new', 'source', period)) };
    case 'leaderboard_calls':
      return { kind: 'bars', items: await run(session, (tx) => groupedFacts(tx, session, 'calls_out', 'user', period)) };
    case 'leaderboard_visits':
      return { kind: 'bars', items: await run(session, (tx) => groupedFacts(tx, session, 'visits_done', 'user', period)) };
    case 'leaderboard_deals':
      return { kind: 'bars', items: await run(session, (tx) => groupedFacts(tx, session, 'deal_value_paise', 'user', period)) };
    case 'uncontacted': {
      const [r] = await run(session, (tx) => tx.execute<{ n: number; oldest: string | null }>(sql`
        select count(*)::int as n, min(l.created_at)::text as oldest from leads l
        where l.deleted_at is null and l.status in ('new', 'open') and l.first_contacted_at is null
          and ${scopeOn(session, 'leads', 'l.owner_user_id')}`));
      return { kind: 'kpi', value: num(r?.n), hint: r?.oldest ? `Oldest waiting since ${formatDate(r.oldest)}` : 'Everyone has been contacted' };
    }
    case 'overdue_tasks': {
      const [r] = await run(session, (tx) => tx.execute<{ n: number }>(sql`
        select count(*)::int as n from tasks t
        where t.deleted_at is null and t.status = 'open' and t.due_at < now() and ${scopeOn(session, 'tasks', 't.assignee_id')}`));
      return { kind: 'kpi', value: num(r?.n), hint: 'Open and past their due time' };
    }
    case 'leases_expiring': {
      const [r] = await run(session, (tx) => tx.execute<{ n: number; soon: number }>(sql`
        select count(*)::int as n, count(*) filter (where ls.end_date <= ${addDays(today, 30)}::date)::int as soon from leases ls
        where ls.deleted_at is null and ls.status in ('active', 'notice_period')
          and ls.end_date between ${today}::date and ${addDays(today, 90)}::date and ${scopeOn(session, 'leases', 'ls.agent_user_id')}`));
      return { kind: 'kpi', value: num(r?.n), hint: `${num(r?.soon)} within 30 days` };
    }
    case 'receivables': {
      const [r] = await run(session, (tx) => tx.execute<{ due: number; overdue: number }>(sql`
        with d as (
          select d.due_date,
            greatest(d.amount_paise + coalesce(d.gst_paise, 0) + coalesce(d.interest_paise, 0)
              - coalesce((select sum(p.amount_paise) from payments p where p.demand_id = d.id and p.status = 'cleared' and p.deleted_at is null), 0), 0) as open
          from demands d where d.deleted_at is null and d.status in ('raised', 'sent', 'partially_paid', 'overdue'))
        select coalesce(sum(open), 0)::float8 as due, coalesce(sum(open) filter (where due_date < ${today}::date), 0)::float8 as overdue from d`));
      return { kind: 'kpi', value: num(r?.due), hint: `${formatINR(num(r?.overdue))} overdue` };
    }
    case 'pipeline_funnel': {
      const rows = await run(session, (tx) => tx.execute<{ pipeline: string; stage: string; id: string; n: number }>(sql`
        with open_leads as (
          select l.pipeline_id, l.stage_id from leads l
          where l.deleted_at is null and l.status in ('new', 'open') and ${scopeOn(session, 'leads', 'l.owner_user_id')}),
        main as (select pipeline_id from open_leads group by 1 order by count(*) desc limit 1)
        select p.name as pipeline, s.name as stage, s.id::text as id, count(o.stage_id)::int as n
        from main join pipelines p on p.id = main.pipeline_id
        join stages s on s.pipeline_id = p.id and s.category = 'open' and s.is_active and s.deleted_at is null
        left join open_leads o on o.stage_id = s.id
        group by p.name, s.name, s.id, s.position order by s.position`));
      return { kind: 'funnel', steps: rows.map((x) => ({ key: x.id, label: x.stage, value: num(x.n) })), hint: rows[0] ? `${rows[0].pipeline} pipeline` : undefined };
    }
    case 'inventory': {
      const rows = await run(session, (tx) => tx.execute<{ status: string; n: number }>(sql`
        select u.status::text as status, count(*)::int as n from units u where u.deleted_at is null group by 1`));
      const LABEL: Record<string, string> = { available: 'Available', hold: 'On hold', blocked: 'Blocked', booked: 'Booked', sold: 'Sold', not_released: 'Not released' };
      return { kind: 'bars', items: rows.sort((a, b) => num(b.n) - num(a.n)).map((x) => ({ key: x.status, label: LABEL[x.status] ?? x.status.replace(/_/g, ' '), value: num(x.n) })) };
    }
    case 'commission_pipeline': {
      const rows = await run(session, (tx) => tx.execute<{ status: string; v: number }>(sql`
        select c.status::text as status, sum(c.amount_paise)::float8 as v from commissions c
        where c.deleted_at is null and c.status in ('due', 'invoiced', 'paid', 'settled') and ${scopeOn(session, 'commissions', 'c.user_id')}
        group by 1`));
      const ORDER = ['due', 'invoiced', 'paid', 'settled'];
      const LABEL: Record<string, string> = { due: 'Due', invoiced: 'Invoiced', paid: 'Paid', settled: 'Settled' };
      return { kind: 'funnel', steps: ORDER.map((k) => ({ key: k, label: LABEL[k]!, value: num(rows.find((x) => x.status === k)?.v) })) };
    }
    case 'visits_today': {
      const rows = await run(session, (tx) => tx.execute<{ id: string; code: string; at: string; status: string; client: string | null; agent: string | null; place: string | null }>(sql`
        select v.id::text, v.code, v.scheduled_start::text as at, v.status::text as status, c.full_name as client, u.full_name as agent,
          (select coalesce(b.name, l.title) from visit_listings vl join listings l on l.id = vl.listing_id left join buildings b on b.id = l.building_id
             where vl.visit_id = v.id order by vl.sequence limit 1) as place
        from visits v left join contacts c on c.id = v.contact_id left join users u on u.id = v.agent_user_id
        where v.deleted_at is null and ${inRange('v.scheduled_start', { from: today, to: today })}
          and v.status not in ('cancelled', 'rescheduled') and ${scopeOn(session, 'visits', 'v.agent_user_id')}
        order by v.scheduled_start limit 8`));
      return {
        kind: 'list',
        empty: 'No site visits today.',
        rows: rows.map((x) => ({ id: x.id, title: `${formatTime(x.at)}  ${x.client ?? 'Client'}`, sub: [x.place, x.agent].filter(Boolean).join(', '), meta: x.status.replace(/_/g, ' '), href: `/app/visits/${x.id}` })),
      };
    }
  }
  return { kind: 'kpi', value: null };
}

// ---------------------------------------------------------------- public API

/** Values for any list of tile keys (hidden tiles dropped). Lane M14-D reuses this for reports. */
export async function loadTiles(session: Session, keys: string[], period: PeriodRange): Promise<TileData[]> {
  const defs = visibleTiles(session, keys);
  const rollupDefs = defs.filter((d) => d.metrics && d.kind === 'kpi');
  const metrics = [...new Set(rollupDefs.flatMap((d) => d.metrics ?? []))];
  const span: DateRange = { from: period.previous.from, to: period.to };
  const [idx, live] = await Promise.all([
    rollupDefs.length ? run(session, (tx) => loadFacts(tx, session, metrics, span)) : Promise.resolve(new Map() as FactIndex),
    Promise.all(defs.filter((d) => !(d.metrics && d.kind === 'kpi')).map(async (d) => [d.key, await liveTile(d, { session, period })] as const)),
  ]);
  const liveMap = new Map(live);
  return defs.map((def) => ({ def, value: liveMap.get(def.key) ?? rollupTile(def, idx, period) ?? { kind: 'kpi', value: null } }));
}

export async function loadDashboard(session: Session, key: DashboardKey, period: PeriodRange): Promise<DashboardData> {
  const t0 = performance.now();
  const refreshed = await run(session, (tx) => ensureFresh(tx, PAGE_MAX_AGE_S));
  const dashboard = DASHBOARDS[key];
  const tiles = await loadTiles(session, dashboard.tiles, period);
  return { dashboard, period, tiles, refreshedAt: refreshed, ms: Math.round(performance.now() - t0) };
}

/** "Refresh now": recompute the rollups unless they were refreshed in the last few seconds. */
export async function refreshNow(session: Session): Promise<string | null> {
  return run(session, (tx) => ensureFresh(tx, 5));
}

// ---------------------------------------------------------------- drill-down

type DrillRaw = { id: string; href: string | null; c: (string | number | null)[] };

function table(columns: string[], rows: DrillRaw[]): DrillTable {
  return {
    columns,
    truncated: rows.length > DRILL_LIMIT,
    rows: rows.slice(0, DRILL_LIMIT).map((r) => ({ id: r.id, href: r.href ?? undefined, cells: r.c.map((v) => (v === null || v === undefined || v === '' ? '' : String(v))) })),
  };
}

async function leadDrill(tx: Tx, session: Session, where: SQL, order: SQL, extra?: { label: string; expr: SQL; fmt?: (v: string | number | null) => string }): Promise<DrillTable> {
  const rows = await tx.execute<{ id: string; code: string; name: string | null; source: string | null; stage: string | null; owner: string | null; created: string; extra: string | number | null }>(sql`
    select l.id::text, l.code, c.full_name as name, s.name as source, st.name as stage, u.full_name as owner, l.created_at::text as created,
      ${extra ? extra.expr : sql`null`} as extra
    from leads l join contacts c on c.id = l.contact_id
    left join lead_sources s on s.id = l.source_id left join stages st on st.id = l.stage_id left join users u on u.id = l.owner_user_id
    where l.deleted_at is null and ${where} and ${scopeOn(session, 'leads', 'l.owner_user_id')}
    order by ${order} limit ${DRILL_LIMIT + 1}`);
  const cols = ['Lead', 'Name', 'Source', 'Stage', 'Owner', 'Created'];
  if (extra) cols.push(extra.label);
  return table(cols, rows.map((r) => ({
    id: r.id, href: `/app/leads/${r.code}`,
    c: [r.code, r.name, r.source, r.stage, r.owner ?? 'Unassigned', formatDate(r.created), ...(extra ? [extra.fmt ? extra.fmt(r.extra) : r.extra] : [])],
  })));
}

export async function drillTile(session: Session, key: string, period: PeriodRange): Promise<DrillTable | null> {
  const def = TILES[key];
  if (!def?.hasDrill || !can(session, def.module, 'view')) return null;
  const p: DateRange = period;
  const today = istDate();
  return run(session, async (tx): Promise<DrillTable | null> => {
    switch (key) {
      case 'leads_new':
        return leadDrill(tx, session, inRange('l.created_at', p), sql`l.created_at desc`);
      case 'leads_won':
        return leadDrill(tx, session, sql`l.won_at is not null and ${inRange('l.won_at', p)}`, sql`l.won_at desc`, { label: 'Won', expr: sql`l.won_at::text`, fmt: (v) => (v ? formatDate(String(v)) : '') });
      case 'sla_breaches':
        return leadDrill(tx, session, sql`l.sla_breached and ${inRange('l.created_at', p)}`, sql`l.created_at desc`);
      case 'first_response':
        return leadDrill(tx, session, sql`l.first_contacted_at is not null and l.time_to_first_contact_seconds is not null and ${inRange('l.first_contacted_at', p)}`, sql`l.time_to_first_contact_seconds desc`, {
          label: 'First response', expr: sql`l.time_to_first_contact_seconds`, fmt: (v) => formatDuration(num(v)),
        });
      case 'uncontacted':
        return leadDrill(tx, session, sql`l.status in ('new', 'open') and l.first_contacted_at is null`, sql`l.created_at asc`);
      case 'calls_out':
      case 'calls_missed': {
        const where = key === 'calls_out' ? sql`k.direction = 'outbound'` : sql`k.direction = 'inbound' and k.answered_at is null`;
        const rows = await tx.execute<{ id: string; at: string; who: string | null; code: string | null; answered: boolean; talk: number | null }>(sql`
          select k.id::text, k.started_at::text as at, u.full_name as who, l.code, (k.answered_at is not null) as answered, k.talk_seconds as talk
          from calls k left join users u on u.id = k.user_id left join leads l on l.id = k.lead_id
          where k.deleted_at is null and k.started_at is not null and ${where} and ${inRange('k.started_at', p)} and ${scopeOn(session, 'calls', 'k.user_id')}
          order by k.started_at desc limit ${DRILL_LIMIT + 1}`);
        return table(['When', 'Person', 'Lead', 'Answered', 'Talk time'], rows.map((r) => ({
          id: r.id, href: r.code ? `/app/leads/${r.code}` : null,
          c: [`${formatDate(r.at)}, ${formatTime(r.at)}`, r.who ?? 'Nobody', r.code, r.answered ? 'Yes' : 'No', r.talk ? formatDuration(num(r.talk)) : ''],
        })));
      }
      case 'visits_done': {
        const rows = await tx.execute<{ id: string; code: string; at: string; client: string | null; agent: string | null; lead: string | null }>(sql`
          select v.id::text, v.code, coalesce(v.check_out_at, v.check_in_at, v.scheduled_start)::text as at, c.full_name as client, u.full_name as agent, l.code as lead
          from visits v left join contacts c on c.id = v.contact_id left join users u on u.id = v.agent_user_id left join leads l on l.id = v.lead_id
          where v.deleted_at is null and v.status = 'completed' and ${inRange('coalesce(v.check_out_at, v.check_in_at, v.scheduled_start)', p)}
            and ${scopeOn(session, 'visits', 'v.agent_user_id')}
          order by 3 desc limit ${DRILL_LIMIT + 1}`);
        return table(['Visit', 'Done', 'Client', 'Agent', 'Lead'], rows.map((r) => ({ id: r.id, href: `/app/visits/${r.id}`, c: [r.code, formatDate(r.at), r.client, r.agent, r.lead] })));
      }
      case 'deals_won':
      case 'deal_value': {
        const rows = await tx.execute<{ id: string; code: string; title: string; type: string; agent: string | null; value: number | null; at: string }>(sql`
          select d.id::text, d.code, d.title, d.deal_type::text as type, u.full_name as agent, d.value_paise::float8 as value, d.closed_at::text as at
          from deals d left join users u on u.id = d.agent_user_id
          where d.deleted_at is null and d.status = 'won' and d.closed_at is not null and ${inRange('d.closed_at', p)} and ${scopeOn(session, 'deals', 'd.agent_user_id')}
          order by d.closed_at desc limit ${DRILL_LIMIT + 1}`);
        return table(['Deal', 'Title', 'Type', 'Agent', 'Value', 'Closed'], rows.map((r) => ({
          id: r.id, href: `/app/deals/${r.code}`, c: [r.code, r.title, r.type, r.agent, r.value ? formatINR(num(r.value)) : '', formatDate(r.at)],
        })));
      }
      case 'bookings': {
        const rows = await tx.execute<{ id: string; code: string; project: string | null; unit: string | null; value: number | null; at: string }>(sql`
          select b.id::text, b.code, pr.name as project, un.unit_number as unit, b.agreement_value_paise::float8 as value, b.confirmed_at::text as at
          from bookings b left join projects pr on pr.id = b.project_id left join units un on un.id = b.unit_id left join leads l on l.id = b.lead_id
          where b.deleted_at is null and b.status = 'confirmed' and b.confirmed_at is not null and ${inRange('b.confirmed_at', p)}
          order by b.confirmed_at desc limit ${DRILL_LIMIT + 1}`);
        return table(['Booking', 'Project', 'Unit', 'Agreement value', 'Confirmed'], rows.map((r) => ({
          id: r.id, href: `/app/bookings/${r.id}`, c: [r.code, r.project, r.unit, r.value ? formatINR(num(r.value)) : '', formatDate(r.at)],
        })));
      }
      case 'collections': {
        const rows = await tx.execute<{ id: string; at: string; payer: string | null; mode: string; amount: number; ref: string | null; booking: string | null }>(sql`
          select pm.id::text, pm.received_at::text as at, c.full_name as payer, pm.mode::text as mode, pm.amount_paise::float8 as amount, pm.reference as ref, pm.booking_id::text as booking
          from payments pm left join contacts c on c.id = pm.contact_id
          where pm.deleted_at is null and pm.status = 'cleared' and pm.received_at is not null and ${inRange('pm.received_at', p)}
          order by pm.received_at desc limit ${DRILL_LIMIT + 1}`);
        return table(['Received', 'From', 'Mode', 'Amount', 'Reference'], rows.map((r) => ({
          id: r.id, href: r.booking ? `/app/bookings/${r.booking}` : '/app/payments', c: [formatDate(r.at), r.payer, r.mode.replace(/_/g, ' '), formatINR(num(r.amount)), r.ref],
        })));
      }
      case 'receivables': {
        const rows = await tx.execute<{ id: string; code: string; booking: string | null; due: string; status: string; open: number }>(sql`
          select d.id::text, d.code, d.booking_id::text as booking, d.due_date::text as due, d.status::text as status,
            greatest(d.amount_paise + coalesce(d.gst_paise, 0) + coalesce(d.interest_paise, 0)
              - coalesce((select sum(pm.amount_paise) from payments pm where pm.demand_id = d.id and pm.status = 'cleared' and pm.deleted_at is null), 0), 0)::float8 as open
          from demands d where d.deleted_at is null and d.status in ('raised', 'sent', 'partially_paid', 'overdue')
          order by d.due_date asc limit ${DRILL_LIMIT + 1}`);
        return table(['Demand', 'Due on', 'Status', 'Still due'], rows.map((r) => ({
          id: r.id, href: r.booking ? `/app/bookings/${r.booking}` : null,
          c: [r.code, `${formatDate(r.due)}${r.due < today ? ' (overdue)' : ''}`, r.status.replace(/_/g, ' '), formatINR(num(r.open))],
        })));
      }
      case 'leases_expiring': {
        const rows = await tx.execute<{ id: string; code: string; end: string; rent: number | null; agent: string | null; renewal: string | null }>(sql`
          select ls.id::text, ls.code, ls.end_date::text as end, ls.rent_paise_monthly::float8 as rent, u.full_name as agent, ls.renewal_status::text as renewal
          from leases ls left join users u on u.id = ls.agent_user_id
          where ls.deleted_at is null and ls.status in ('active', 'notice_period')
            and ls.end_date between ${today}::date and ${addDays(today, 90)}::date and ${scopeOn(session, 'leases', 'ls.agent_user_id')}
          order by ls.end_date limit ${DRILL_LIMIT + 1}`);
        return table(['Lease', 'Ends', 'Rent a month', 'Agent', 'Renewal'], rows.map((r) => ({
          id: r.id, href: `/app/leases/${r.id}`, c: [r.code, formatDate(r.end), r.rent ? formatINR(num(r.rent)) : '', r.agent, (r.renewal ?? '').replace(/_/g, ' ')],
        })));
      }
      case 'overdue_tasks': {
        const rows = await tx.execute<{ id: string; title: string; due: string; who: string | null; lead: string | null }>(sql`
          select t.id::text, t.title, t.due_at::text as due, u.full_name as who, l.code as lead
          from tasks t left join users u on u.id = t.assignee_id left join leads l on l.id = t.lead_id
          where t.deleted_at is null and t.status = 'open' and t.due_at < now() and ${scopeOn(session, 'tasks', 't.assignee_id')}
          order by t.due_at asc limit ${DRILL_LIMIT + 1}`);
        return table(['Task', 'Was due', 'Assigned to', 'Lead'], rows.map((r) => ({
          id: r.id, href: r.lead ? `/app/leads/${r.lead}` : '/app/tasks', c: [r.title, `${formatDate(r.due)}, ${formatTime(r.due)}`, r.who, r.lead],
        })));
      }
    }
    return null;
  });
}
