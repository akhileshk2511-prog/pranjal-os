// Custom report builder: a whitelist of entities, dimensions, measures and list fields. Every SQL fragment here is a
// constant; user input only picks keys and supplies filter values, which are bound as parameters.
import { z } from 'zod';
import type { AppModule } from '@/lib/auth/types';
import type { ColumnKind } from './types';

export interface Dim {
  key: string;
  label: string;
  expr: string;
  kind?: ColumnKind;
}
export interface Measure {
  key: string;
  label: string;
  expr: string;
  kind: ColumnKind;
}
export interface Entity {
  key: string;
  label: string;
  module: AppModule;
  from: string;
  where: string;
  owner: string;
  /** Column the date range applies to. */
  date: string;
  dateIsDay?: boolean;
  dims: Dim[];
  measures: Measure[];
  /** Extra columns for list mode, on top of the dimensions. No phone numbers or emails, ever. */
  fields: Dim[];
}

const agent = (u: string): Dim => ({ key: 'agent', label: 'Agent', expr: `coalesce(${u}.full_name, 'Unassigned')` });
const month = (col: string): Dim => ({ key: 'month', label: 'Month', expr: `to_char(${col} at time zone 'Asia/Kolkata', 'YYYY-MM')` });
const day = (col: string): Dim => ({ key: 'day', label: 'Day', expr: `((${col}) at time zone 'Asia/Kolkata')::date::text`, kind: 'date' });
const lbl = (key: string, label: string, col: string): Dim => ({ key, label, expr: `initcap(replace(${col}::text, '_', ' '))` });
const count: Measure = { key: 'count', label: 'Count', expr: 'count(*)::int', kind: 'count' };
const pctExpr = (cond: string) => `round(100.0 * count(*) filter (where ${cond}) / nullif(count(*), 0), 1)::float8`;

export const ENTITIES: Entity[] = [
  {
    key: 'leads', label: 'Leads', module: 'leads',
    from: 'leads l left join users u on u.id = l.owner_user_id left join lead_sources s on s.id = l.source_id left join stages st on st.id = l.stage_id left join campaigns cp on cp.id = l.campaign_id',
    where: 'l.deleted_at is null', owner: 'l.owner_user_id', date: 'l.created_at',
    dims: [
      agent('u'), { key: 'source', label: 'Source', expr: `coalesce(s.name, 'Unknown')` }, { key: 'stage', label: 'Stage', expr: `coalesce(st.name, 'None')` },
      lbl('status', 'Status', 'l.status'), lbl('temperature', 'Temperature', 'l.temperature'), lbl('intent', 'Intent', 'l.intent'),
      { key: 'campaign', label: 'Campaign', expr: `coalesce(cp.name, 'No campaign')` }, lbl('segment', 'Segment', 'l.segment'),
      month('l.created_at'), day('l.created_at'),
    ],
    measures: [
      count,
      { key: 'won', label: 'Won', expr: `count(*) filter (where l.status = 'won')::int`, kind: 'count' },
      { key: 'hot', label: 'Hot', expr: `count(*) filter (where l.temperature = 'hot')::int`, kind: 'count' },
      { key: 'visited', label: 'Visited', expr: 'count(*) filter (where l.visits_count > 0)::int', kind: 'count' },
      { key: 'conversion', label: 'Conversion', expr: pctExpr(`l.status = 'won'`), kind: 'percent' },
      { key: 'avg_score', label: 'Average score', expr: 'round(avg(l.score), 0)::float8', kind: 'number' },
      { key: 'avg_budget', label: 'Average budget', expr: 'round(avg(l.budget_max_paise))::float8', kind: 'money' },
    ],
    fields: [
      { key: 'code', label: 'Lead', expr: 'l.code' },
      { key: 'created', label: 'Created', expr: `(l.created_at at time zone 'Asia/Kolkata')::date::text`, kind: 'date' },
      { key: 'budget', label: 'Budget', expr: 'l.budget_max_paise::float8', kind: 'money' },
      { key: 'score', label: 'Score', expr: 'l.score', kind: 'number' },
    ],
  },
  {
    key: 'calls', label: 'Calls', module: 'calls',
    from: 'calls c left join users u on u.id = c.user_id left join dispositions d on d.id = c.disposition_id',
    where: 'c.deleted_at is null', owner: 'c.user_id', date: 'coalesce(c.started_at, c.created_at)',
    dims: [agent('u'), lbl('direction', 'Direction', 'c.direction'), lbl('status', 'Status', 'c.status'), { key: 'outcome', label: 'Outcome', expr: `coalesce(d.label, 'No outcome')` }, month('coalesce(c.started_at, c.created_at)'), day('coalesce(c.started_at, c.created_at)')],
    measures: [
      count,
      { key: 'connected', label: 'Connected', expr: 'count(*) filter (where c.talk_seconds > 0)::int', kind: 'count' },
      { key: 'connect_pct', label: 'Connect rate', expr: pctExpr('c.talk_seconds > 0'), kind: 'percent' },
      { key: 'talk_min', label: 'Talk time', expr: 'round(coalesce(sum(c.talk_seconds), 0) / 60.0, 1)::float8', kind: 'minutes' },
      { key: 'avg_talk', label: 'Average talk', expr: 'round(avg(c.talk_seconds) filter (where c.talk_seconds > 0) / 60.0, 1)::float8', kind: 'minutes' },
    ],
    fields: [
      { key: 'started', label: 'When', expr: `((coalesce(c.started_at, c.created_at)) at time zone 'Asia/Kolkata')::date::text`, kind: 'date' },
      { key: 'talk', label: 'Talk (min)', expr: 'round(coalesce(c.talk_seconds, 0) / 60.0, 1)::float8', kind: 'minutes' },
    ],
  },
  {
    key: 'visits', label: 'Site visits', module: 'visits',
    from: 'visits v left join users u on u.id = v.agent_user_id', where: 'v.deleted_at is null', owner: 'v.agent_user_id', date: 'v.scheduled_start',
    dims: [agent('u'), lbl('status', 'Status', 'v.status'), lbl('type', 'Type', 'v.type'), lbl('booked_via', 'Booked via', 'v.booked_via'), month('v.scheduled_start'), day('v.scheduled_start')],
    measures: [
      count,
      { key: 'completed', label: 'Done', expr: `count(*) filter (where v.status = 'completed')::int`, kind: 'count' },
      { key: 'no_show', label: 'No-show', expr: `count(*) filter (where v.status = 'no_show')::int`, kind: 'count' },
      { key: 'leads', label: 'Leads', expr: 'count(distinct v.lead_id)::int', kind: 'count' },
    ],
    fields: [{ key: 'code', label: 'Visit', expr: 'v.code' }, { key: 'when', label: 'Date', expr: `(v.scheduled_start at time zone 'Asia/Kolkata')::date::text`, kind: 'date' }],
  },
  {
    key: 'listings', label: 'Listings', module: 'listings',
    from: 'listings l left join users u on u.id = l.agent_user_id left join micro_markets mm on mm.id = l.micro_market_id', where: 'l.deleted_at is null', owner: 'l.agent_user_id', date: 'l.created_at',
    dims: [
      lbl('type', 'Type', 'l.listing_type'), lbl('status', 'Status', 'l.status'), { key: 'micro_market', label: 'Micro-market', expr: `coalesce(mm.name, 'Not set')` }, agent('u'),
      { key: 'bhk', label: 'BHK', expr: `coalesce(l.bhk::text || ' BHK', 'Not set')` }, lbl('furnishing', 'Furnishing', 'l.furnishing'), lbl('segment', 'Segment', 'l.segment'), month('l.created_at'),
    ],
    measures: [
      count,
      { key: 'avg_price', label: 'Average price', expr: 'round(avg(l.price_paise))::float8', kind: 'money' },
      { key: 'avg_rent', label: 'Average rent', expr: 'round(avg(l.rent_paise_monthly))::float8', kind: 'money' },
      { key: 'enquiries', label: 'Enquiries', expr: 'coalesce(sum(l.enquiry_count), 0)::int', kind: 'count' },
      { key: 'views', label: 'Views', expr: 'coalesce(sum(l.view_count), 0)::int', kind: 'count' },
    ],
    fields: [{ key: 'code', label: 'Listing', expr: 'l.code' }, { key: 'title', label: 'Title', expr: `coalesce(l.title, '')` }, { key: 'price', label: 'Price', expr: 'coalesce(l.price_paise, l.rent_paise_monthly)::float8', kind: 'money' }],
  },
  {
    key: 'bookings', label: 'Bookings', module: 'bookings',
    from: 'bookings b join projects p on p.id = b.project_id left join deals d on d.id = b.deal_id left join leads ld on ld.id = b.lead_id',
    where: 'b.deleted_at is null', owner: 'coalesce(d.agent_user_id, ld.owner_user_id)', date: 'coalesce(b.confirmed_at, b.created_at)',
    dims: [{ key: 'project', label: 'Project', expr: 'p.name' }, lbl('status', 'Status', 'b.status'), month('coalesce(b.confirmed_at, b.created_at)')],
    measures: [
      count,
      { key: 'agreement_value', label: 'Agreement value', expr: 'coalesce(sum(b.agreement_value_paise), 0)::float8', kind: 'money' },
      { key: 'booking_amount', label: 'Booking amount', expr: 'coalesce(sum(b.booking_amount_paise), 0)::float8', kind: 'money' },
    ],
    fields: [{ key: 'code', label: 'Booking', expr: 'b.code' }, { key: 'value', label: 'Agreement value', expr: 'b.agreement_value_paise::float8', kind: 'money' }],
  },
  {
    key: 'commissions', label: 'Commissions', module: 'commissions',
    from: 'commissions cm left join users u on u.id = cm.user_id left join partners pt on pt.id = cm.partner_id', where: 'cm.deleted_at is null', owner: 'cm.user_id', date: 'cm.created_at',
    dims: [lbl('status', 'Status', 'cm.status'), lbl('beneficiary', 'Beneficiary type', 'cm.beneficiary'), { key: 'person', label: 'Person or partner', expr: `coalesce(u.full_name, pt.firm_name, 'The firm')` }, month('cm.created_at')],
    measures: [
      count,
      { key: 'amount', label: 'Amount', expr: 'coalesce(sum(cm.amount_paise), 0)::float8', kind: 'money' },
      { key: 'gst', label: 'GST', expr: 'coalesce(sum(cm.gst_paise), 0)::float8', kind: 'money' },
      { key: 'tds', label: 'TDS', expr: 'coalesce(sum(cm.tds_paise), 0)::float8', kind: 'money' },
    ],
    fields: [{ key: 'amount_each', label: 'Amount', expr: 'cm.amount_paise::float8', kind: 'money' }],
  },
  {
    key: 'leases', label: 'Leases', module: 'leases',
    from: 'leases l left join users u on u.id = l.agent_user_id', where: 'l.deleted_at is null', owner: 'l.agent_user_id', date: 'l.start_date', dateIsDay: true,
    dims: [lbl('status', 'Status', 'l.status'), lbl('renewal', 'Renewal stage', 'l.renewal_status'), lbl('agreement', 'Agreement', 'l.agreement_type'), agent('u'), { key: 'month', label: 'Start month', expr: `to_char(l.start_date, 'YYYY-MM')` }],
    measures: [
      count,
      { key: 'rent', label: 'Monthly rent', expr: 'coalesce(sum(l.rent_paise_monthly), 0)::float8', kind: 'money' },
      { key: 'avg_rent', label: 'Average rent', expr: 'round(avg(l.rent_paise_monthly))::float8', kind: 'money' },
      { key: 'deposits', label: 'Deposits', expr: 'coalesce(sum(l.deposit_paise), 0)::float8', kind: 'money' },
    ],
    fields: [{ key: 'code', label: 'Lease', expr: 'l.code' }, { key: 'end', label: 'Ends', expr: 'l.end_date::text', kind: 'date' }],
  },
  {
    key: 'tasks', label: 'Tasks', module: 'tasks',
    from: 'tasks t left join users u on u.id = t.assignee_id', where: 't.deleted_at is null', owner: 't.assignee_id', date: 't.due_at',
    dims: [{ ...agent('u'), label: 'Assignee' }, lbl('type', 'Type', 't.type'), lbl('status', 'Status', 't.status'), lbl('priority', 'Priority', 't.priority'), month('t.due_at')],
    measures: [
      count,
      { key: 'done', label: 'Done', expr: `count(*) filter (where t.status = 'done')::int`, kind: 'count' },
      { key: 'overdue', label: 'Overdue', expr: `count(*) filter (where t.status in ('open', 'snoozed') and t.due_at < now())::int`, kind: 'count' },
    ],
    fields: [{ key: 'title', label: 'Task', expr: 't.title' }, { key: 'due', label: 'Due', expr: `(t.due_at at time zone 'Asia/Kolkata')::date::text`, kind: 'date' }],
  },
];

export const ENTITY_BY_KEY = new Map(ENTITIES.map((e) => [e.key, e]));

/** What the builder needs on the client: keys and labels only, never SQL. */
export interface EntityOption {
  key: string;
  label: string;
  dims: { key: string; label: string }[];
  measures: { key: string; label: string }[];
  fields: { key: string; label: string }[];
}
export const entityOption = (e: Entity): EntityOption => ({
  key: e.key,
  label: e.label,
  dims: e.dims.map((d) => ({ key: d.key, label: d.label })),
  measures: e.measures.map((m) => ({ key: m.key, label: m.label })),
  fields: [...e.dims, ...e.fields].map((f) => ({ key: f.key, label: f.label })),
});

const key = z.string().regex(/^[a-z_0-9]{1,40}$/);
export const customDefinitionSchema = z
  .object({
    object: key,
    mode: z.enum(['summary', 'list']).default('summary'),
    groupBy: z.array(key).max(2).default([]),
    measures: z.array(key).max(6).default([]),
    fields: z.array(key).max(12).default([]),
    filters: z.array(z.object({ field: key, value: z.string().trim().min(1).max(120) })).max(6).default([]),
    chart: z.enum(['bar', 'line', 'none']).default('bar'),
  })
  .superRefine((d, ctx) => {
    const e = ENTITY_BY_KEY.get(d.object);
    if (!e) return ctx.addIssue({ code: 'custom', message: 'Pick what to report on', path: ['object'] });
    const dimKeys = new Set(e.dims.map((x) => x.key));
    const fieldKeys = new Set([...e.dims, ...e.fields].map((x) => x.key));
    const measureKeys = new Set(e.measures.map((x) => x.key));
    if (d.mode === 'summary') {
      if (!d.groupBy.length) ctx.addIssue({ code: 'custom', message: 'Pick at least one thing to group by', path: ['groupBy'] });
      if (!d.measures.length) ctx.addIssue({ code: 'custom', message: 'Pick at least one number to show', path: ['measures'] });
      if (d.groupBy.some((g) => !dimKeys.has(g))) ctx.addIssue({ code: 'custom', message: 'Unknown grouping', path: ['groupBy'] });
      if (d.measures.some((m) => !measureKeys.has(m))) ctx.addIssue({ code: 'custom', message: 'Unknown measure', path: ['measures'] });
    } else {
      if (!d.fields.length) ctx.addIssue({ code: 'custom', message: 'Pick at least one column', path: ['fields'] });
      if (d.fields.some((f) => !fieldKeys.has(f))) ctx.addIssue({ code: 'custom', message: 'Unknown column', path: ['fields'] });
    }
    if (d.filters.some((f) => !dimKeys.has(f.field))) ctx.addIssue({ code: 'custom', message: 'Filters work on groupings only', path: ['filters'] });
  });
export type CustomDefinition = z.output<typeof customDefinitionSchema>;
