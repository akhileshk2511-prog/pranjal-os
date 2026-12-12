// The prebuilt report catalogue. Each report is one server-side SQL query, run inside withOrg so RLS keeps it to
// the organisation, with the caller's data scope applied to the owner column. Money is paise; ratios come from SQL.
import { sql, type SQL } from 'drizzle-orm';
import type { AppModule } from '@/lib/auth/types';
import type { ReportCategory, ReportChart, ReportColumn, ReportFilterKey, ReportSummary } from './types';

export interface QueryCtx {
  from: string;
  to: string;
  /** Timestamp column inside the IST date range. */
  range: (col: string) => SQL;
  /** Date column inside the range. */
  days: (col: string) => SQL;
  /** Timestamp column up to the end of the range (balances). */
  until: (col: string) => SQL;
  /** Data scope (and the agent filter) on an owner column expression. */
  scope: (ownerExpr: string) => SQL;
  /** Optional filters; true when not set. */
  source: (col: string) => SQL;
  project: (col: string) => SQL;
}

export interface ReportDef {
  key: string;
  name: string;
  description: string;
  category: ReportCategory;
  /** Module the caller must be able to view. */
  module: AppModule;
  /** Owner column for data scope. Reports without one need org-wide view of the module. */
  owner?: string;
  usesDates: boolean;
  filters: ReportFilterKey[];
  columns: ReportColumn[];
  chart?: ReportChart;
  query: (c: QueryCtx) => SQL;
}

const T = (key: string, label: string): ReportColumn => ({ key, label, kind: 'text' });
const N = (key: string, label: string): ReportColumn => ({ key, label, kind: 'count' });
const M = (key: string, label: string): ReportColumn => ({ key, label, kind: 'money' });
const P = (key: string, label: string): ReportColumn => ({ key, label, kind: 'percent' });
const MIN = (key: string, label: string): ReportColumn => ({ key, label, kind: 'minutes' });
const D = (key: string, label: string): ReportColumn => ({ key, label, kind: 'days' });
const DATE = (key: string, label: string): ReportColumn => ({ key, label, kind: 'date' });
const raw = (s: string) => sql.raw(s);
const ist = (col: string) => raw(`(${col} at time zone 'Asia/Kolkata')::date`);
const pctOf = (part: string, whole: string) => raw(`round(100.0 * (${part}) / nullif(${whole}, 0), 1)::float8`);
const label = (col: string) => raw(`initcap(replace(${col}::text, '_', ' '))`);
const agentName = (u: string) => raw(`coalesce(${u}.full_name, 'Unassigned')`);

const SALE_TYPES = `('resale','new_project','pre_leased','redevelopment')`;
const RENT_TYPES = `('rent','lease')`;

export const REPORTS: ReportDef[] = [
  // ---------------- Leads ----------------
  {
    key: 'leads_by_source', name: 'Leads by source', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'New leads per source with hot leads, visits, wins and conversion.',
    columns: [T('source', 'Source'), N('leads', 'Leads'), N('hot', 'Hot'), N('visited', 'Visited'), N('won', 'Won'), N('lost', 'Lost or junk'), P('conversion', 'Conversion')],
    chart: { type: 'bar', x: 'source', y: ['leads', 'won'] },
    query: (c) => sql`
      select coalesce(s.name, 'Unknown') as source, count(*)::int as leads,
        count(*) filter (where l.temperature = 'hot')::int as hot,
        count(*) filter (where l.visits_count > 0)::int as visited,
        count(*) filter (where l.status = 'won')::int as won,
        count(*) filter (where l.status in ('lost', 'junk'))::int as lost,
        ${pctOf(`count(*) filter (where l.status = 'won')`, 'count(*)')} as conversion
      from leads l left join lead_sources s on s.id = l.source_id
      where l.deleted_at is null and ${c.range('l.created_at')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by 1 order by leads desc`,
  },
  {
    key: 'leads_by_campaign', name: 'Leads by campaign', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'New leads per campaign, how many visited and how many closed.',
    columns: [T('campaign', 'Campaign'), N('leads', 'Leads'), N('visited', 'Visited'), N('won', 'Won'), P('conversion', 'Conversion')],
    chart: { type: 'bar', x: 'campaign', y: ['leads'] },
    query: (c) => sql`
      select coalesce(cp.name, 'No campaign') as campaign, count(*)::int as leads,
        count(*) filter (where l.visits_count > 0)::int as visited,
        count(*) filter (where l.status = 'won')::int as won,
        ${pctOf(`count(*) filter (where l.status = 'won')`, 'count(*)')} as conversion
      from leads l left join campaigns cp on cp.id = l.campaign_id
      where l.deleted_at is null and ${c.range('l.created_at')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by 1 order by leads desc`,
  },
  {
    key: 'leads_by_micro_market', name: 'Demand by micro-market', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'Which localities new leads are asking for. A lead with two localities counts in both.',
    columns: [T('micro_market', 'Micro-market'), N('leads', 'Leads'), N('buy', 'Buy or invest'), N('rent', 'Rent or lease'), N('won', 'Won')],
    chart: { type: 'bar', x: 'micro_market', y: ['leads'] },
    query: (c) => sql`
      select coalesce(mm.name, 'Not given') as micro_market, count(distinct l.id)::int as leads,
        count(distinct l.id) filter (where l.intent in ('buy', 'invest'))::int as buy,
        count(distinct l.id) filter (where l.intent in ('rent', 'lease'))::int as rent,
        count(distinct l.id) filter (where l.status = 'won')::int as won
      from leads l left join lateral unnest(l.micro_market_ids) as u(id) on true left join micro_markets mm on mm.id = u.id
      where l.deleted_at is null and ${c.range('l.created_at')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by 1 order by leads desc`,
  },
  {
    key: 'leads_by_day', name: 'Lead flow by day', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'New leads each day, with hot leads.',
    columns: [DATE('day', 'Day'), N('leads', 'Leads'), N('hot', 'Hot')],
    chart: { type: 'line', x: 'day', y: ['leads', 'hot'] },
    query: (c) => sql`
      select ${ist('l.created_at')}::text as day, count(*)::int as leads, count(*) filter (where l.temperature = 'hot')::int as hot
      from leads l
      where l.deleted_at is null and ${c.range('l.created_at')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by 1 order by 1`,
  },
  {
    key: 'lead_status_mix', name: 'Lead status mix', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'Where the leads created in the period stand today.',
    columns: [T('status', 'Status'), N('leads', 'Leads'), P('share', 'Share')],
    chart: { type: 'bar', x: 'status', y: ['leads'] },
    query: (c) => sql`
      select ${label('l.status')} as status, count(*)::int as leads, round(100.0 * count(*) / sum(count(*)) over (), 1)::float8 as share
      from leads l
      where l.deleted_at is null and ${c.range('l.created_at')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by l.status order by leads desc`,
  },
  {
    key: 'response_time', name: 'Speed to first contact', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'How fast each agent reaches new leads: median, average and share inside 5 minutes.',
    columns: [T('agent', 'Agent'), N('leads', 'Leads'), N('contacted', 'Contacted'), MIN('median_min', 'Median'), MIN('avg_min', 'Average'), P('within_5', 'Within 5 min')],
    chart: { type: 'bar', x: 'agent', y: ['median_min'] },
    query: (c) => sql`
      select ${agentName('u')} as agent, count(*)::int as leads, count(l.time_to_first_contact_seconds)::int as contacted,
        round((percentile_cont(0.5) within group (order by l.time_to_first_contact_seconds) / 60.0)::numeric, 1)::float8 as median_min,
        round(avg(l.time_to_first_contact_seconds) / 60.0, 1)::float8 as avg_min,
        ${pctOf('count(*) filter (where l.time_to_first_contact_seconds <= 300)', 'count(l.time_to_first_contact_seconds)')} as within_5
      from leads l left join users u on u.id = l.owner_user_id
      where l.deleted_at is null and ${c.range('l.created_at')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by 1 order by leads desc`,
  },
  {
    key: 'sla_breaches', name: 'SLA breaches', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'New leads that missed the first response SLA, per agent.',
    columns: [T('agent', 'Agent'), N('leads', 'Leads'), N('breached', 'Breached'), P('breach_pct', 'Breach rate'), MIN('avg_assign_min', 'Time to assign')],
    chart: { type: 'bar', x: 'agent', y: ['breached'] },
    query: (c) => sql`
      select ${agentName('u')} as agent, count(*)::int as leads, count(*) filter (where l.sla_breached)::int as breached,
        ${pctOf('count(*) filter (where l.sla_breached)', 'count(*)')} as breach_pct,
        round(avg(l.time_to_assign_seconds) / 60.0, 1)::float8 as avg_assign_min
      from leads l left join users u on u.id = l.owner_user_id
      where l.deleted_at is null and ${c.range('l.created_at')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by 1 order by breached desc, leads desc`,
  },
  {
    key: 'funnel_conversion', name: 'Pipeline funnel', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'Of the leads created in the period, how many reached each stage. Lost stages show leads lost there.',
    columns: [T('pipeline', 'Pipeline'), T('stage', 'Stage'), N('leads', 'Leads'), P('of_created', 'Of created')],
    query: (c) => sql`
      with base as (
        select l.id, l.pipeline_id, l.stage_id from leads l
        where l.deleted_at is null and ${c.range('l.created_at')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      ),
      reach as (
        select b.id, b.pipeline_id, max(s.position) as maxpos from base b
        join stages s on s.pipeline_id = b.pipeline_id and s.category <> 'lost'
          and (s.id = b.stage_id or exists (select 1 from stage_history h where h.lead_id = b.id and h.to_stage_id = s.id))
        group by 1, 2
      ),
      tot as (select pipeline_id, count(*) as n from base group by 1),
      per as (
        select p.name as pipeline, s.name as stage, p.position as pp, s.position as sp, t.n,
          case when s.category = 'lost' then (select count(*) from base b where b.stage_id = s.id)
               else (select count(*) from reach r where r.pipeline_id = s.pipeline_id and r.maxpos >= s.position) end as leads
        from stages s join pipelines p on p.id = s.pipeline_id join tot t on t.pipeline_id = p.id
        where s.is_active and s.deleted_at is null and p.deleted_at is null
      )
      select pipeline, stage, leads::int as leads, ${pctOf('leads', 'n')} as of_created from per order by pp, sp`,
  },
  {
    key: 'stage_ageing', name: 'Stage ageing', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: false, filters: ['agent', 'source'],
    description: 'Open leads in each stage today and how long they have sat there.',
    columns: [T('pipeline', 'Pipeline'), T('stage', 'Stage'), N('leads', 'Open leads'), D('avg_days', 'Average age'), N('over_14', 'Over 14 days')],
    query: (c) => sql`
      select p.name as pipeline, s.name as stage, count(l.id)::int as leads,
        round(avg(extract(epoch from now() - coalesce(h.entered, l.created_at)) / 86400)::numeric, 1)::float8 as avg_days,
        count(*) filter (where now() - coalesce(h.entered, l.created_at) > interval '14 days')::int as over_14
      from leads l join stages s on s.id = l.stage_id join pipelines p on p.id = l.pipeline_id
      left join lateral (select max(sh.created_at) as entered from stage_history sh where sh.lead_id = l.id and sh.to_stage_id = l.stage_id) h on true
      where l.deleted_at is null and s.category = 'open' and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by p.name, s.name, p.position, s.position order by p.position, s.position`,
  },
  {
    key: 'lost_reasons', name: 'Lost reasons', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'Why leads were lost in the period.',
    columns: [T('reason', 'Reason'), N('leads', 'Leads'), P('share', 'Share')],
    chart: { type: 'bar', x: 'reason', y: ['leads'] },
    query: (c) => sql`
      select coalesce(r.name, 'No reason given') as reason, count(*)::int as leads, round(100.0 * count(*) / sum(count(*)) over (), 1)::float8 as share
      from leads l left join lost_reasons r on r.id = l.lost_reason_id
      where l.deleted_at is null and l.status = 'lost' and ${c.range('coalesce(l.lost_at, l.updated_at)')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by 1 order by leads desc`,
  },
  {
    key: 'demand_by_budget', name: 'Demand by budget', category: 'Leads', module: 'leads', owner: 'l.owner_user_id', usesDates: true, filters: ['agent', 'source'],
    description: 'New leads by intent and budget band.',
    columns: [T('intent', 'Intent'), T('band', 'Budget'), N('leads', 'Leads')],
    query: (c) => sql`
      select ${label('l.intent')} as intent, b.band, count(*)::int as leads
      from leads l cross join lateral (
        select case
          when l.intent in ('rent', 'lease') then case
            when l.rent_max_paise is null then 'Not given'
            when l.rent_max_paise < 5000000 then 'Under ₹50K a month'
            when l.rent_max_paise < 10000000 then '₹50K to ₹1 L a month'
            when l.rent_max_paise < 20000000 then '₹1 L to ₹2 L a month'
            else '₹2 L a month and above' end
          else case
            when l.budget_max_paise is null then 'Not given'
            when l.budget_max_paise < 1000000000 then 'Under ₹1 Cr'
            when l.budget_max_paise < 2000000000 then '₹1 Cr to ₹2 Cr'
            when l.budget_max_paise < 5000000000 then '₹2 Cr to ₹5 Cr'
            else '₹5 Cr and above' end
        end as band,
        coalesce(case when l.intent in ('rent', 'lease') then l.rent_max_paise else l.budget_max_paise end, 99999999999) as ord
      ) b
      where l.deleted_at is null and ${c.range('l.created_at')} and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by l.intent, b.band order by l.intent, min(b.ord)`,
  },
  // ---------------- Team ----------------
  {
    key: 'agent_productivity', name: 'Agent productivity', category: 'Team', module: 'leads', owner: 'u.id', usesDates: true, filters: ['agent'],
    description: 'Per person: new leads, calls, talk time, visits done, tasks done and wins.',
    columns: [T('agent', 'Agent'), N('new_leads', 'New leads'), N('calls', 'Calls'), MIN('talk_min', 'Talk time'), N('visits', 'Visits done'), N('tasks_done', 'Tasks done'), N('won', 'Won')],
    chart: { type: 'bar', x: 'agent', y: ['visits', 'won'] },
    query: (c) => sql`
      select * from (
        select u.full_name as agent,
          (select count(*) from leads l where l.owner_user_id = u.id and l.deleted_at is null and ${c.range('l.created_at')})::int as new_leads,
          (select count(*) from calls cl where cl.user_id = u.id and cl.deleted_at is null and ${c.range('cl.created_at')})::int as calls,
          (select round(coalesce(sum(cl.talk_seconds), 0) / 60.0, 1) from calls cl where cl.user_id = u.id and cl.deleted_at is null and ${c.range('cl.created_at')})::float8 as talk_min,
          (select count(*) from visits v where v.agent_user_id = u.id and v.deleted_at is null and v.status = 'completed' and ${c.range('v.scheduled_start')})::int as visits,
          (select count(*) from tasks t where t.assignee_id = u.id and t.deleted_at is null and t.status = 'done' and ${c.range('t.completed_at')})::int as tasks_done,
          (select count(*) from leads l where l.owner_user_id = u.id and l.deleted_at is null and l.status = 'won' and ${c.range('l.won_at')})::int as won
        from users u where u.deleted_at is null and u.is_active and ${c.scope('u.id')}
      ) x where new_leads + calls + visits + tasks_done + won > 0
      order by won desc, visits desc, calls desc`,
  },
  {
    key: 'task_completion', name: 'Task completion', category: 'Team', module: 'tasks', owner: 't.assignee_id', usesDates: true, filters: ['agent'],
    description: 'Tasks due in the period: done, done on time and still overdue.',
    columns: [T('agent', 'Assignee'), N('due', 'Due'), N('done', 'Done'), N('on_time', 'On time'), N('overdue', 'Overdue now'), P('on_time_pct', 'On time rate')],
    chart: { type: 'bar', x: 'agent', y: ['done', 'overdue'] },
    query: (c) => sql`
      select ${agentName('u')} as agent, count(*)::int as due, count(*) filter (where t.status = 'done')::int as done,
        count(*) filter (where t.status = 'done' and t.completed_at <= t.due_at)::int as on_time,
        count(*) filter (where t.status in ('open', 'snoozed') and t.due_at < now())::int as overdue,
        ${pctOf(`count(*) filter (where t.status = 'done' and t.completed_at <= t.due_at)`, 'count(*)')} as on_time_pct
      from tasks t left join users u on u.id = t.assignee_id
      where t.deleted_at is null and ${c.range('t.due_at')} and ${c.scope('t.assignee_id')}
      group by 1 order by due desc`,
  },
  {
    key: 'follow_up_discipline', name: 'Follow-up discipline', category: 'Team', module: 'leads', owner: 'l.owner_user_id', usesDates: false, filters: ['agent', 'source'],
    description: 'Open leads today: overdue follow-ups, none set, and leads quiet for a week.',
    columns: [T('agent', 'Agent'), N('open', 'Open leads'), N('overdue', 'Follow-up overdue'), N('none_set', 'No follow-up set'), N('quiet_7', 'Quiet 7+ days')],
    query: (c) => sql`
      select ${agentName('u')} as agent, count(*)::int as open,
        count(*) filter (where l.next_follow_up_at < now())::int as overdue,
        count(*) filter (where l.next_follow_up_at is null)::int as none_set,
        count(*) filter (where coalesce(l.last_activity_at, l.created_at) < now() - interval '7 days')::int as quiet_7
      from leads l left join users u on u.id = l.owner_user_id
      where l.deleted_at is null and l.status in ('new', 'open') and ${c.scope('l.owner_user_id')} and ${c.source('l.source_id')}
      group by 1 order by overdue desc, open desc`,
  },
  // ---------------- Calls ----------------
  {
    key: 'calls_by_agent', name: 'Calls by agent', category: 'Calls', module: 'calls', owner: 'c.user_id', usesDates: true, filters: ['agent'],
    description: 'Dials, connects, connect rate and talk time per person.',
    columns: [T('agent', 'Agent'), N('calls', 'Calls'), N('outbound', 'Outbound'), N('inbound', 'Inbound'), N('connected', 'Connected'), P('connect_pct', 'Connect rate'), MIN('talk_min', 'Talk time'), MIN('avg_talk', 'Average call')],
    chart: { type: 'bar', x: 'agent', y: ['calls', 'connected'] },
    query: (c) => sql`
      select ${agentName('u')} as agent, count(*)::int as calls,
        count(*) filter (where c.direction = 'outbound')::int as outbound, count(*) filter (where c.direction = 'inbound')::int as inbound,
        count(*) filter (where c.talk_seconds > 0)::int as connected,
        ${pctOf('count(*) filter (where c.talk_seconds > 0)', 'count(*)')} as connect_pct,
        round(coalesce(sum(c.talk_seconds), 0) / 60.0, 1)::float8 as talk_min,
        round(avg(c.talk_seconds) filter (where c.talk_seconds > 0) / 60.0, 1)::float8 as avg_talk
      from calls c left join users u on u.id = c.user_id
      where c.deleted_at is null and ${c.range('coalesce(c.started_at, c.created_at)')} and ${c.scope('c.user_id')}
      group by 1 order by calls desc`,
  },
  {
    key: 'calls_by_day', name: 'Calls by day', category: 'Calls', module: 'calls', owner: 'c.user_id', usesDates: true, filters: ['agent'],
    description: 'Calls, connects and missed calls each day.',
    columns: [DATE('day', 'Day'), N('calls', 'Calls'), N('connected', 'Connected'), N('missed', 'Missed or no answer'), P('connect_pct', 'Connect rate')],
    chart: { type: 'line', x: 'day', y: ['calls', 'connected'] },
    query: (c) => sql`
      select ${ist('coalesce(c.started_at, c.created_at)')}::text as day, count(*)::int as calls,
        count(*) filter (where c.talk_seconds > 0)::int as connected,
        count(*) filter (where c.status in ('missed', 'no_answer'))::int as missed,
        ${pctOf('count(*) filter (where c.talk_seconds > 0)', 'count(*)')} as connect_pct
      from calls c
      where c.deleted_at is null and ${c.range('coalesce(c.started_at, c.created_at)')} and ${c.scope('c.user_id')}
      group by 1 order by 1`,
  },
  {
    key: 'call_outcomes', name: 'Call outcomes', category: 'Calls', module: 'calls', owner: 'c.user_id', usesDates: true, filters: ['agent'],
    description: 'Dispositions logged on calls.',
    columns: [T('outcome', 'Outcome'), N('calls', 'Calls'), P('share', 'Share')],
    chart: { type: 'bar', x: 'outcome', y: ['calls'] },
    query: (c) => sql`
      select coalesce(d.label, 'No outcome logged') as outcome, count(*)::int as calls, round(100.0 * count(*) / sum(count(*)) over (), 1)::float8 as share
      from calls c left join dispositions d on d.id = c.disposition_id
      where c.deleted_at is null and ${c.range('coalesce(c.started_at, c.created_at)')} and ${c.scope('c.user_id')}
      group by 1 order by calls desc`,
  },
  {
    key: 'missed_inbound', name: 'Missed inbound calls', category: 'Calls', module: 'calls', owner: 'c.user_id', usesDates: true, filters: ['agent'],
    description: 'Inbound calls each day: answered, missed, and callback tasks created.',
    columns: [DATE('day', 'Day'), N('inbound', 'Inbound'), N('answered', 'Answered'), N('missed', 'Missed'), P('missed_pct', 'Missed rate'), N('callbacks', 'Callback tasks')],
    chart: { type: 'line', x: 'day', y: ['inbound', 'missed'] },
    query: (c) => sql`
      select d.day::text as day, d.inbound::int, d.answered::int, d.missed::int, ${pctOf('d.missed', 'd.inbound')} as missed_pct,
        (select count(*) from tasks t where t.source = 'missed_call' and t.deleted_at is null and ${ist('t.created_at')} = d.day)::int as callbacks
      from (
        select ${ist('coalesce(c.started_at, c.created_at)')} as day, count(*) as inbound,
          count(*) filter (where c.talk_seconds > 0) as answered,
          count(*) filter (where c.status in ('missed', 'no_answer', 'busy')) as missed
        from calls c
        where c.deleted_at is null and c.direction = 'inbound' and ${c.range('coalesce(c.started_at, c.created_at)')} and ${c.scope('c.user_id')}
        group by 1
      ) d order by d.day`,
  },
  // ---------------- Visits ----------------
  {
    key: 'visits_by_agent', name: 'Site visits by agent', category: 'Visits', module: 'visits', owner: 'v.agent_user_id', usesDates: true, filters: ['agent'],
    description: 'Visits planned in the period: done, no-shows, cancelled and completion rate.',
    columns: [T('agent', 'Agent'), N('planned', 'Planned'), N('completed', 'Done'), N('no_show', 'No-show'), N('cancelled', 'Cancelled'), P('completion', 'Completion')],
    chart: { type: 'bar', x: 'agent', y: ['completed', 'no_show'] },
    query: (c) => sql`
      select ${agentName('u')} as agent, count(*)::int as planned,
        count(*) filter (where v.status = 'completed')::int as completed,
        count(*) filter (where v.status = 'no_show')::int as no_show,
        count(*) filter (where v.status = 'cancelled')::int as cancelled,
        ${pctOf(`count(*) filter (where v.status = 'completed')`, `count(*) filter (where v.status in ('completed', 'no_show'))`)} as completion
      from visits v left join users u on u.id = v.agent_user_id
      where v.deleted_at is null and ${c.range('v.scheduled_start')} and ${c.scope('v.agent_user_id')}
      group by 1 order by planned desc`,
  },
  {
    key: 'visit_conversion', name: 'Visit to closure', category: 'Visits', module: 'visits', owner: 'v.agent_user_id', usesDates: true, filters: ['agent'],
    description: 'Leads who saw homes in the period, revisits, and how many have closed.',
    columns: [T('agent', 'Agent'), N('leads', 'Leads visited'), N('visits', 'Visits done'), N('revisits', 'Revisits'), N('won', 'Closed'), P('closure', 'Closure rate')],
    query: (c) => sql`
      select ${agentName('u')} as agent, count(distinct v.lead_id)::int as leads, count(*)::int as visits,
        count(*) filter (where v.revisit_number > 1)::int as revisits,
        count(distinct v.lead_id) filter (where l.status = 'won')::int as won,
        ${pctOf(`count(distinct v.lead_id) filter (where l.status = 'won')`, 'count(distinct v.lead_id)')} as closure
      from visits v left join users u on u.id = v.agent_user_id left join leads l on l.id = v.lead_id
      where v.deleted_at is null and v.status = 'completed' and ${c.range('v.scheduled_start')} and ${c.scope('v.agent_user_id')}
      group by 1 order by leads desc`,
  },
  {
    key: 'visit_feedback', name: 'Visit feedback', category: 'Visits', module: 'visits', owner: 'v.agent_user_id', usesDates: true, filters: ['agent'],
    description: 'Next step agreed after each viewing and the average chance of closing.',
    columns: [T('next_step', 'Next step'), N('responses', 'Responses'), { key: 'avg_close', label: 'Average close chance', kind: 'percent' }],
    chart: { type: 'bar', x: 'next_step', y: ['responses'] },
    query: (c) => sql`
      select coalesce(${label('f.next_step')}, 'Not given') as next_step, count(*)::int as responses, round(avg(f.close_probability)::numeric, 0)::float8 as avg_close
      from visit_feedback f join visits v on v.id = f.visit_id
      where f.deleted_at is null and v.deleted_at is null and ${c.range('v.scheduled_start')} and ${c.scope('v.agent_user_id')}
      group by 1 order by responses desc`,
  },
  // ---------------- Listings ----------------
  {
    key: 'listing_ageing', name: 'Listing ageing', category: 'Listings', module: 'listings', owner: 'l.agent_user_id', usesDates: false, filters: ['agent'],
    description: 'Available listings today by how long they have been on the market.',
    columns: [T('listing_type', 'Type'), N('d0_30', '0 to 30 days'), N('d31_60', '31 to 60'), N('d61_90', '61 to 90'), N('d90_plus', 'Over 90'), N('total', 'Total'), D('avg_days', 'Average age')],
    query: (c) => sql`
      select ${label('l.listing_type')} as listing_type,
        count(*) filter (where a.age <= 30)::int as d0_30, count(*) filter (where a.age > 30 and a.age <= 60)::int as d31_60,
        count(*) filter (where a.age > 60 and a.age <= 90)::int as d61_90, count(*) filter (where a.age > 90)::int as d90_plus,
        count(*)::int as total, round(avg(a.age), 0)::float8 as avg_days
      from listings l cross join lateral (select extract(epoch from now() - coalesce(l.published_at, l.created_at)) / 86400 as age) a
      where l.deleted_at is null and l.status = 'available' and ${c.scope('l.agent_user_id')}
      group by l.listing_type order by total desc`,
  },
  {
    key: 'price_drops', name: 'Price changes', category: 'Listings', module: 'listings', owner: 'l.agent_user_id', usesDates: true, filters: ['agent'],
    description: 'Every price or rent cut in the period, newest first.',
    columns: [T('code', 'Listing'), T('title', 'Title'), DATE('changed_on', 'Changed on'), M('old_price', 'Was'), M('new_price', 'Now'), P('drop_pct', 'Cut')],
    query: (c) => sql`
      select l.code, coalesce(l.title, '') as title, ${ist('h.created_at')}::text as changed_on, h.old_paise::float8 as old_price, h.new_paise::float8 as new_price,
        ${pctOf('h.old_paise - h.new_paise', 'h.old_paise')} as drop_pct
      from price_history h join listings l on l.id = h.listing_id
      where l.deleted_at is null and h.new_paise < h.old_paise and ${c.range('h.created_at')} and ${c.scope('l.agent_user_id')}
      order by h.created_at desc limit 1000`,
  },
  {
    key: 'listing_performance', name: 'Listing performance', category: 'Listings', module: 'listings', owner: 'l.agent_user_id', usesDates: false, filters: ['agent'],
    description: 'Live listings ranked by enquiries, with views, shares and visits.',
    columns: [T('code', 'Listing'), T('title', 'Title'), N('views', 'Views'), N('enquiries', 'Enquiries'), N('shares', 'Shares'), N('visits', 'Visits'), D('days_live', 'Days live')],
    query: (c) => sql`
      select l.code, coalesce(l.title, '') as title, coalesce(l.view_count, 0)::int as views, coalesce(l.enquiry_count, 0)::int as enquiries,
        coalesce(l.share_count, 0)::int as shares, coalesce(l.visit_count, 0)::int as visits,
        round(extract(epoch from now() - coalesce(l.published_at, l.created_at)) / 86400, 0)::float8 as days_live
      from listings l
      where l.deleted_at is null and l.status in ('available', 'on_hold', 'under_offer') and ${c.scope('l.agent_user_id')}
      order by enquiries desc, views desc limit 200`,
  },
  {
    key: 'stock_by_micro_market', name: 'Stock by micro-market', category: 'Listings', module: 'listings', owner: 'l.agent_user_id', usesDates: false, filters: ['agent'],
    description: 'Available homes per locality with the median asking price and rent.',
    columns: [T('micro_market', 'Micro-market'), N('for_sale', 'For sale'), M('median_price', 'Median price'), N('for_rent', 'For rent'), M('median_rent', 'Median rent a month')],
    chart: { type: 'bar', x: 'micro_market', y: ['for_sale', 'for_rent'] },
    query: (c) => sql`
      select coalesce(mm.name, 'Not set') as micro_market,
        count(*) filter (where l.listing_type in ${raw(SALE_TYPES)})::int as for_sale,
        (percentile_cont(0.5) within group (order by l.price_paise) filter (where l.listing_type in ${raw(SALE_TYPES)}))::float8 as median_price,
        count(*) filter (where l.listing_type in ${raw(RENT_TYPES)})::int as for_rent,
        (percentile_cont(0.5) within group (order by l.rent_paise_monthly) filter (where l.listing_type in ${raw(RENT_TYPES)}))::float8 as median_rent
      from listings l left join micro_markets mm on mm.id = l.micro_market_id
      where l.deleted_at is null and l.status = 'available' and ${c.scope('l.agent_user_id')}
      group by 1 order by count(*) desc`,
  },
  // ---------------- Projects ----------------
  {
    key: 'inventory_status', name: 'Inventory status', category: 'Projects', module: 'units', usesDates: false, filters: ['project'],
    description: 'Units per project by status today, and the share sold.',
    columns: [T('project', 'Project'), N('units', 'Units'), N('available', 'Available'), N('hold', 'On hold'), N('booked', 'Booked'), N('sold', 'Sold'), N('blocked', 'Blocked'), P('sold_pct', 'Sold')],
    chart: { type: 'bar', x: 'project', y: ['available', 'booked'] },
    query: (c) => sql`
      select p.name as project, count(u.id)::int as units,
        count(*) filter (where u.status = 'available')::int as available, count(*) filter (where u.status = 'hold')::int as hold,
        count(*) filter (where u.status = 'booked')::int as booked, count(*) filter (where u.status = 'sold')::int as sold,
        count(*) filter (where u.status in ('blocked', 'not_released'))::int as blocked,
        ${pctOf(`count(*) filter (where u.status in ('booked', 'sold'))`, `count(*) filter (where u.status <> 'not_released')`)} as sold_pct
      from projects p join units u on u.project_id = p.id and u.deleted_at is null
      where p.deleted_at is null and ${c.project('p.id')}
      group by p.name order by p.name`,
  },
  {
    key: 'inventory_by_bhk', name: 'Inventory by configuration', category: 'Projects', module: 'units', usesDates: false, filters: ['project'],
    description: 'Units per project and BHK, what is left and the average carpet area.',
    columns: [T('project', 'Project'), T('config', 'Configuration'), N('units', 'Units'), N('available', 'Available'), N('booked', 'Booked or sold'), { key: 'avg_carpet', label: 'Average carpet (sq ft)', kind: 'number' }],
    query: (c) => sql`
      select p.name as project, coalesce(u.bhk::text || ' BHK', coalesce(u.unit_type, 'Other')) as config, count(*)::int as units,
        count(*) filter (where u.status = 'available')::int as available,
        count(*) filter (where u.status in ('booked', 'sold'))::int as booked,
        round(avg(u.carpet_sqft), 0)::float8 as avg_carpet
      from units u join projects p on p.id = u.project_id
      where u.deleted_at is null and p.deleted_at is null and ${c.project('p.id')}
      group by p.name, u.bhk, u.unit_type order by p.name, u.bhk nulls last`,
  },
  {
    key: 'bookings_by_project', name: 'Bookings by project', category: 'Projects', module: 'bookings', owner: 'coalesce(d.agent_user_id, ld.owner_user_id)', usesDates: true, filters: ['agent', 'project'],
    description: 'Confirmed bookings in the period with agreement value, plus cancellations.',
    columns: [T('project', 'Project'), N('bookings', 'Bookings'), M('agreement_value', 'Agreement value'), M('booking_amount', 'Booking amount'), N('cancelled', 'Cancelled')],
    chart: { type: 'bar', x: 'project', y: ['bookings'] },
    query: (c) => sql`
      select p.name as project, count(*) filter (where b.status = 'confirmed')::int as bookings,
        coalesce(sum(b.agreement_value_paise) filter (where b.status = 'confirmed'), 0)::float8 as agreement_value,
        coalesce(sum(b.booking_amount_paise) filter (where b.status = 'confirmed'), 0)::float8 as booking_amount,
        count(*) filter (where b.status = 'cancelled')::int as cancelled
      from bookings b join projects p on p.id = b.project_id left join deals d on d.id = b.deal_id left join leads ld on ld.id = b.lead_id
      where b.deleted_at is null and b.status in ('confirmed', 'cancelled') and ${c.range('coalesce(b.cancelled_at, b.confirmed_at, b.created_at)')}
        and ${c.scope('coalesce(d.agent_user_id, ld.owner_user_id)')} and ${c.project('p.id')}
      group by p.name order by bookings desc`,
  },
  // ---------------- Finance ----------------
  {
    key: 'collections', name: 'Collections', category: 'Finance', module: 'payments', usesDates: true, filters: ['project'],
    description: 'Per project: demands falling due in the period, money collected in the period, and overdue demands today.',
    columns: [T('project', 'Project'), M('demanded', 'Demanded'), M('collected', 'Collected'), M('overdue', 'Overdue today'), N('overdue_count', 'Overdue demands')],
    chart: { type: 'bar', x: 'project', y: ['demanded', 'collected'] },
    query: (c) => sql`
      select p.name as project,
        coalesce(sum(dm.amount_paise + dm.gst_paise) filter (where dm.status not in ('draft', 'cancelled') and ${c.days('dm.due_date')}), 0)::float8 as demanded,
        coalesce((select sum(py.amount_paise) from payments py join bookings b2 on b2.id = py.booking_id
          where b2.project_id = p.id and py.deleted_at is null and py.status = 'cleared' and ${c.range('coalesce(py.received_at, py.created_at)')}), 0)::float8 as collected,
        coalesce(sum(dm.amount_paise + dm.gst_paise + dm.interest_paise) filter (where dm.status in ('raised', 'sent', 'partially_paid', 'overdue') and dm.due_date < current_date), 0)::float8 as overdue,
        count(dm.id) filter (where dm.status in ('raised', 'sent', 'partially_paid', 'overdue') and dm.due_date < current_date)::int as overdue_count
      from projects p join bookings b on b.project_id = p.id and b.deleted_at is null left join demands dm on dm.booking_id = b.id and dm.deleted_at is null
      where p.deleted_at is null and ${c.project('p.id')}
      group by p.id, p.name order by p.name`,
  },
  {
    key: 'payments_by_mode', name: 'Payments by mode', category: 'Finance', module: 'payments', usesDates: true, filters: [],
    description: 'Money received by payment mode, with bounced and pending items.',
    columns: [T('mode', 'Mode'), N('payments', 'Payments'), M('cleared', 'Cleared'), M('gst', 'GST in cleared'), N('pending', 'Pending'), N('bounced', 'Bounced')],
    chart: { type: 'bar', x: 'mode', y: ['cleared'] },
    query: (c) => sql`
      select case when py.mode in ('upi', 'neft', 'rtgs', 'imps') then upper(py.mode::text) else initcap(py.mode::text) end as mode,
        count(*)::int as payments,
        coalesce(sum(py.amount_paise) filter (where py.status = 'cleared'), 0)::float8 as cleared,
        coalesce(sum(py.gst_paise) filter (where py.status = 'cleared'), 0)::float8 as gst,
        count(*) filter (where py.status = 'pending')::int as pending,
        count(*) filter (where py.status = 'bounced')::int as bounced
      from payments py
      where py.deleted_at is null and ${c.range('coalesce(py.received_at, py.created_at)')}
      group by py.mode order by cleared desc`,
  },
  {
    key: 'commission_status', name: 'Commission pipeline', category: 'Finance', module: 'commissions', owner: 'cm.user_id', usesDates: true, filters: ['agent'],
    description: 'Commission entries created in the period by stage, with GST and TDS.',
    columns: [T('status', 'Status'), N('entries', 'Entries'), M('amount', 'Amount'), M('gst', 'GST'), M('tds', 'TDS')],
    chart: { type: 'bar', x: 'status', y: ['amount'] },
    query: (c) => sql`
      select ${label('cm.status')} as status, count(*)::int as entries, coalesce(sum(cm.amount_paise), 0)::float8 as amount,
        coalesce(sum(cm.gst_paise), 0)::float8 as gst, coalesce(sum(cm.tds_paise), 0)::float8 as tds
      from commissions cm
      where cm.deleted_at is null and cm.status <> 'cancelled' and ${c.range('cm.created_at')} and ${c.scope('cm.user_id')}
      group by cm.status order by min(array_position(array['projected','due','invoiced','paid','settled']::text[], cm.status::text))`,
  },
  {
    key: 'commission_by_beneficiary', name: 'Commission by person', category: 'Finance', module: 'commissions', owner: 'cm.user_id', usesDates: true, filters: ['agent'],
    description: 'Earned, paid and still due per agent, partner and the firm.',
    columns: [T('beneficiary', 'Beneficiary'), T('kind', 'Type'), M('earned', 'Earned'), M('paid', 'Paid'), M('due', 'Still due'), M('tds', 'TDS')],
    query: (c) => sql`
      select coalesce(u.full_name, pt.firm_name, case when cm.beneficiary = 'firm' then 'The firm' else 'Unknown' end) as beneficiary,
        ${label('cm.beneficiary')} as kind,
        coalesce(sum(cm.amount_paise) filter (where cm.status in ('due', 'invoiced', 'paid', 'settled')), 0)::float8 as earned,
        coalesce(sum(cm.amount_paise) filter (where cm.status in ('paid', 'settled')), 0)::float8 as paid,
        coalesce(sum(cm.amount_paise) filter (where cm.status in ('due', 'invoiced')), 0)::float8 as due,
        coalesce(sum(cm.tds_paise), 0)::float8 as tds
      from commissions cm left join users u on u.id = cm.user_id left join partners pt on pt.id = cm.partner_id
      where cm.deleted_at is null and cm.status <> 'cancelled' and ${c.range('cm.created_at')} and ${c.scope('cm.user_id')}
      group by 1, 2 order by earned desc`,
  },
  {
    key: 'invoice_ageing', name: 'Unpaid invoices by age', category: 'Finance', module: 'invoices', usesDates: false, filters: [],
    description: 'Issued invoices not yet paid, grouped by days past the due date.',
    columns: [T('bucket', 'Past due'), N('invoices', 'Invoices'), M('amount', 'Invoice total')],
    query: () => sql`
      select b.bucket, count(*)::int as invoices, coalesce(sum(i.total_paise), 0)::float8 as amount
      from invoices i cross join lateral (
        select case when i.due_date is null or i.due_date >= current_date then 'Not yet due'
          when current_date - i.due_date <= 30 then '1 to 30 days'
          when current_date - i.due_date <= 60 then '31 to 60 days'
          when current_date - i.due_date <= 90 then '61 to 90 days'
          else 'Over 90 days' end as bucket,
          case when i.due_date is null or i.due_date >= current_date then 0 else current_date - i.due_date end as ord
      ) b
      where i.deleted_at is null and i.status in ('issued', 'partially_paid')
      group by b.bucket order by min(b.ord)`,
  },
  {
    key: 'gst_summary', name: 'GST on invoices', category: 'Finance', module: 'invoices', usesDates: true, filters: [],
    description: 'Invoices issued per month with taxable value, CGST, SGST, IGST and TDS.',
    columns: [T('month', 'Month'), N('invoices', 'Invoices'), M('taxable', 'Taxable value'), M('cgst', 'CGST'), M('sgst', 'SGST'), M('igst', 'IGST'), M('tds', 'TDS'), M('total', 'Total')],
    query: (c) => sql`
      select to_char(i.issue_date, 'Mon YYYY') as month, count(*)::int as invoices, coalesce(sum(i.subtotal_paise), 0)::float8 as taxable,
        coalesce(sum(i.cgst_paise), 0)::float8 as cgst, coalesce(sum(i.sgst_paise), 0)::float8 as sgst, coalesce(sum(i.igst_paise), 0)::float8 as igst,
        coalesce(sum(i.tds_paise), 0)::float8 as tds, coalesce(sum(i.total_paise), 0)::float8 as total
      from invoices i
      where i.deleted_at is null and i.status not in ('draft', 'void') and ${c.days('i.issue_date')}
      group by to_char(i.issue_date, 'Mon YYYY'), date_trunc('month', i.issue_date) order by date_trunc('month', i.issue_date)`,
  },
  {
    key: 'expenses_by_category', name: 'Expenses by category', category: 'Finance', module: 'expenses', usesDates: true, filters: [],
    description: 'What was spent in the period, by category.',
    columns: [T('category', 'Category'), N('entries', 'Entries'), M('amount', 'Amount'), M('gst', 'GST')],
    chart: { type: 'bar', x: 'category', y: ['amount'] },
    query: (c) => sql`
      select ${label('e.category')} as category, count(*)::int as entries, coalesce(sum(e.amount_paise), 0)::float8 as amount, coalesce(sum(e.gst_paise), 0)::float8 as gst
      from expenses e
      where e.deleted_at is null and ${c.days('e.incurred_on')}
      group by e.category order by amount desc`,
  },
  // ---------------- Rentals ----------------
  {
    key: 'renewals_pipeline', name: 'Renewals pipeline', category: 'Rentals', module: 'leases', owner: 'l.agent_user_id', usesDates: true, filters: ['agent'],
    description: 'Leases ending in the period by renewal stage, with the rent at stake.',
    columns: [T('stage', 'Renewal stage'), N('leases', 'Leases'), M('rent', 'Monthly rent')],
    chart: { type: 'bar', x: 'stage', y: ['leases'] },
    query: (c) => sql`
      select case l.renewal_status when 'due_90' then 'Due in 90 days' when 'due_60' then 'Due in 60 days' when 'due_30' then 'Due in 30 days'
          else ${label('l.renewal_status')} end as stage,
        count(*)::int as leases, coalesce(sum(l.rent_paise_monthly), 0)::float8 as rent
      from leases l
      where l.deleted_at is null and l.status not in ('draft', 'terminated') and ${c.days('l.end_date')} and ${c.scope('l.agent_user_id')}
      group by l.renewal_status order by min(array_position(array['not_due','due_90','due_60','due_30','in_negotiation','renewed','not_renewing']::text[], l.renewal_status::text))`,
  },
  {
    key: 'leases_started', name: 'Leases signed', category: 'Rentals', module: 'leases', owner: 'l.agent_user_id', usesDates: true, filters: ['agent'],
    description: 'Leases starting each month with rent, deposits and brokerage.',
    columns: [T('month', 'Month'), N('leases', 'Leases'), M('rent', 'Monthly rent'), M('deposits', 'Deposits'), M('brokerage', 'Brokerage')],
    chart: { type: 'bar', x: 'month', y: ['leases'] },
    query: (c) => sql`
      select to_char(l.start_date, 'Mon YYYY') as month, count(*)::int as leases, coalesce(sum(l.rent_paise_monthly), 0)::float8 as rent,
        coalesce(sum(l.deposit_paise), 0)::float8 as deposits, coalesce(sum(l.brokerage_paise), 0)::float8 as brokerage
      from leases l
      where l.deleted_at is null and l.status <> 'draft' and ${c.days('l.start_date')} and ${c.scope('l.agent_user_id')}
      group by 1, date_trunc('month', l.start_date) order by date_trunc('month', l.start_date)`,
  },
  {
    key: 'deposit_balances', name: 'Deposit ledger', category: 'Rentals', module: 'deposits', owner: 'ls.agent_user_id', usesDates: true, filters: ['agent'],
    description: 'Ledger balance per account at the end of the period, and the movements inside it.',
    columns: [T('account', 'Account'), M('balance', 'Balance at end'), M('debits', 'Debits in period'), M('credits', 'Credits in period'), N('entries', 'Entries in period')],
    query: (c) => sql`
      select case e.account when 'held_by_pranjal' then 'Held by the firm' when 'held_by_landlord' then 'Held by landlord' else ${label('e.account')} end as account,
        coalesce(sum(case when e.side = 'debit' then e.amount_paise else -e.amount_paise end), 0)::float8 as balance,
        coalesce(sum(e.amount_paise) filter (where e.side = 'debit' and ${c.range('e.occurred_at')}), 0)::float8 as debits,
        coalesce(sum(e.amount_paise) filter (where e.side = 'credit' and ${c.range('e.occurred_at')}), 0)::float8 as credits,
        count(*) filter (where ${c.range('e.occurred_at')})::int as entries
      from deposit_ledger_entries e join leases ls on ls.id = e.lease_id
      where ls.deleted_at is null and ${c.until('e.occurred_at')} and ${c.scope('ls.agent_user_id')}
      group by e.account order by e.account`,
  },
  {
    key: 'maintenance_summary', name: 'Maintenance', category: 'Rentals', module: 'maintenance', owner: 'm.assigned_user_id', usesDates: true, filters: ['agent'],
    description: 'Requests raised in the period by category: open, resolved, time to fix and cost.',
    columns: [T('category', 'Category'), N('requests', 'Requests'), N('open', 'Still open'), N('resolved', 'Resolved'), D('avg_days', 'Time to fix'), M('cost', 'Final cost')],
    query: (c) => sql`
      select coalesce(initcap(m.category), 'Other') as category, count(*)::int as requests,
        count(*) filter (where m.status not in ('resolved', 'closed', 'rejected'))::int as open,
        count(*) filter (where m.status in ('resolved', 'closed'))::int as resolved,
        round(avg(extract(epoch from m.resolved_at - m.created_at) / 86400)::numeric, 1)::float8 as avg_days,
        coalesce(sum(m.actual_cost_paise), 0)::float8 as cost
      from maintenance_requests m
      where m.deleted_at is null and ${c.range('m.created_at')} and ${c.scope('m.assigned_user_id')}
      group by 1 order by requests desc`,
  },
  // ---------------- Marketing ----------------
  {
    key: 'campaign_roi', name: 'Campaign cost and ROI', category: 'Marketing', module: 'ads', usesDates: true, filters: [],
    description: 'Spend per campaign against leads, visits and wins, with cost per result.',
    columns: [T('campaign', 'Campaign'), M('spend', 'Spend'), N('leads', 'Leads'), M('cpl', 'Cost per lead'), N('visited', 'Visited'), M('cost_per_visit', 'Cost per visit'), N('won', 'Won'), M('cost_per_win', 'Cost per win')],
    chart: { type: 'bar', x: 'campaign', y: ['spend'] },
    query: (c) => sql`
      with sp as (select campaign_id, sum(spend_paise)::numeric as spend from ad_spend where deleted_at is null and ${c.days('date')} group by 1),
      ld as (
        select campaign_id, count(*) as leads, count(*) filter (where visits_count > 0) as visited, count(*) filter (where status = 'won') as won
        from leads where deleted_at is null and campaign_id is not null and ${c.range('created_at')} group by 1
      )
      select cp.name as campaign, coalesce(sp.spend, 0)::float8 as spend, coalesce(ld.leads, 0)::int as leads, round(sp.spend / nullif(ld.leads, 0))::float8 as cpl,
        coalesce(ld.visited, 0)::int as visited, round(sp.spend / nullif(ld.visited, 0))::float8 as cost_per_visit,
        coalesce(ld.won, 0)::int as won, round(sp.spend / nullif(ld.won, 0))::float8 as cost_per_win
      from campaigns cp left join sp on sp.campaign_id = cp.id left join ld on ld.campaign_id = cp.id
      where cp.deleted_at is null and (sp.spend is not null or ld.leads is not null)
      order by spend desc, leads desc`,
  },
  {
    key: 'ad_spend_daily', name: 'Ad spend by day', category: 'Marketing', module: 'ads', usesDates: true, filters: [],
    description: 'Daily spend, impressions, clicks and platform leads across Meta and Google.',
    columns: [DATE('day', 'Day'), M('spend', 'Spend'), N('impressions', 'Impressions'), N('clicks', 'Clicks'), P('ctr', 'Click rate'), N('platform_leads', 'Platform leads')],
    chart: { type: 'line', x: 'day', y: ['spend'] },
    query: (c) => sql`
      select a.date::text as day, coalesce(sum(a.spend_paise), 0)::float8 as spend, coalesce(sum(a.impressions), 0)::int as impressions,
        coalesce(sum(a.clicks), 0)::int as clicks, ${pctOf('sum(a.clicks)', 'sum(a.impressions)')} as ctr, coalesce(sum(a.platform_leads), 0)::int as platform_leads
      from ad_spend a where a.deleted_at is null and ${c.days('a.date')}
      group by a.date order by a.date`,
  },
  {
    key: 'nps_monthly', name: 'NPS by month', category: 'Marketing', module: 'ads', usesDates: true, filters: [],
    description: 'Net promoter score from client surveys answered in the period.',
    columns: [T('month', 'Month'), N('responses', 'Responses'), N('promoters', 'Promoters'), N('passives', 'Passives'), N('detractors', 'Detractors'), { key: 'nps', label: 'NPS', kind: 'number' }],
    query: (c) => sql`
      select to_char(date_trunc('month', f.submitted_at at time zone 'Asia/Kolkata'), 'Mon YYYY') as month, count(*)::int as responses,
        count(*) filter (where f.score >= 9)::int as promoters, count(*) filter (where f.score between 7 and 8)::int as passives,
        count(*) filter (where f.score <= 6)::int as detractors,
        round(100.0 * (count(*) filter (where f.score >= 9) - count(*) filter (where f.score <= 6)) / nullif(count(*), 0))::float8 as nps
      from feedback_responses f
      where f.deleted_at is null and f.kind = 'nps' and f.score is not null and f.submitted_at is not null and ${c.range('f.submitted_at')}
      group by date_trunc('month', f.submitted_at at time zone 'Asia/Kolkata') order by date_trunc('month', f.submitted_at at time zone 'Asia/Kolkata')`,
  },
  {
    key: 'walk_ins_by_branch', name: 'Walk-ins by branch', category: 'Marketing', module: 'walk_ins', usesDates: true, filters: [],
    description: 'Office walk-ins: how they checked in, how many became leads, and the wait for an agent.',
    columns: [T('branch', 'Branch'), N('walk_ins', 'Walk-ins'), N('kiosk', 'Kiosk or QR'), N('front_desk', 'Front desk'), N('leads', 'Became leads'), MIN('avg_wait', 'Average wait')],
    query: (c) => sql`
      select coalesce(b.name, 'No branch') as branch, count(*)::int as walk_ins,
        count(*) filter (where w.mode in ('kiosk', 'qr'))::int as kiosk, count(*) filter (where w.mode = 'front_desk')::int as front_desk,
        count(*) filter (where w.lead_id is not null)::int as leads,
        round(avg(extract(epoch from w.assigned_at - w.checked_in_at) / 60)::numeric, 1)::float8 as avg_wait
      from walk_ins w left join branches b on b.id = w.branch_id
      where w.deleted_at is null and ${c.range('w.checked_in_at')}
      group by 1 order by walk_ins desc`,
  },
  {
    key: 'whatsapp_activity', name: 'WhatsApp activity', category: 'Marketing', module: 'inbox', usesDates: true, filters: [],
    description: 'WhatsApp messages each day: sent, delivered, read and received.',
    columns: [DATE('day', 'Day'), N('sent', 'Sent'), N('delivered', 'Delivered'), N('read', 'Read'), P('read_pct', 'Read rate'), N('received', 'Received')],
    chart: { type: 'line', x: 'day', y: ['sent', 'received'] },
    query: (c) => sql`
      select ${ist('m.created_at')}::text as day,
        count(*) filter (where m.direction = 'outbound')::int as sent,
        count(*) filter (where m.direction = 'outbound' and m.status in ('delivered', 'read'))::int as delivered,
        count(*) filter (where m.direction = 'outbound' and m.status = 'read')::int as read,
        ${pctOf(`count(*) filter (where m.direction = 'outbound' and m.status = 'read')`, `count(*) filter (where m.direction = 'outbound')`)} as read_pct,
        count(*) filter (where m.direction = 'inbound')::int as received
      from messages m
      where m.deleted_at is null and m.channel = 'whatsapp' and not m.is_internal_note and ${c.range('m.created_at')}
      group by 1 order by 1`,
  },
];

export const REPORT_BY_KEY = new Map(REPORTS.map((r) => [r.key, r]));

export function summaryOf(r: ReportDef): ReportSummary {
  return { key: r.key, name: r.name, description: r.description, category: r.category, usesDates: r.usesDates, filters: r.filters };
}
