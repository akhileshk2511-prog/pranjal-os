// Tile catalogue and role dashboards. Pure data, safe on server and client.
// Lane M14-D: reports and the custom builder can list TILES and render any key with loadTiles().
import type { RoleKey } from '@/lib/auth/types';
import type { DashboardDef, DashboardKey, TileDef } from './types';

const defs: TileDef[] = [
  // Leads
  { key: 'leads_new', label: 'New leads', description: 'Leads created in the period, from every source.', kind: 'kpi', format: 'count', module: 'leads', better: 'up', metrics: ['leads_new'], timing: 'period', hasDrill: true },
  { key: 'leads_won', label: 'Leads won', description: 'Leads moved to a won stage in the period.', kind: 'kpi', format: 'count', module: 'leads', better: 'up', metrics: ['leads_won'], timing: 'period', hasDrill: true },
  { key: 'win_rate', label: 'Win rate', description: 'Leads won as a share of new leads in the same period.', kind: 'kpi', format: 'percent', module: 'leads', better: 'up', metrics: ['leads_won', 'leads_new'], timing: 'period' },
  { key: 'first_response', label: 'Average first response', description: 'Average time from enquiry to the first call or message, for leads first contacted in the period.', kind: 'kpi', format: 'duration', module: 'leads', better: 'down', metrics: ['first_contact_sec', 'first_contact_n'], timing: 'period', hasDrill: true },
  { key: 'sla_breaches', label: 'Response time missed', description: 'New leads that were not contacted inside their response time.', kind: 'kpi', format: 'count', module: 'leads', better: 'down', metrics: ['leads_sla_breached'], timing: 'period', hasDrill: true },
  { key: 'uncontacted', label: 'Not contacted yet', description: 'Open leads nobody has called or messaged yet.', kind: 'kpi', format: 'count', module: 'leads', better: 'down', timing: 'now', hasDrill: true },
  { key: 'leads_by_source', label: 'Leads by source', description: 'Where new leads came from in the period.', kind: 'bars', format: 'count', module: 'leads', metrics: ['leads_new'], timing: 'period', wide: true },
  { key: 'pipeline_funnel', label: 'Open leads by stage', description: 'Open leads in the main pipeline, stage by stage, right now.', kind: 'funnel', format: 'count', module: 'leads', timing: 'now', wide: true },
  // Calls
  { key: 'calls_out', label: 'Calls made', description: 'Outbound calls dialled in the period.', kind: 'kpi', format: 'count', module: 'calls', better: 'up', metrics: ['calls_out'], timing: 'period', hasDrill: true },
  { key: 'connect_rate', label: 'Connect rate', description: 'Outbound calls answered, as a share of calls made.', kind: 'kpi', format: 'percent', module: 'calls', better: 'up', metrics: ['calls_connected', 'calls_out'], timing: 'period' },
  { key: 'talk_time', label: 'Talk time', description: 'Total time spent talking on calls in the period.', kind: 'kpi', format: 'duration', module: 'calls', better: 'up', metrics: ['talk_sec'], timing: 'period' },
  { key: 'calls_missed', label: 'Missed calls', description: 'Inbound calls nobody answered.', kind: 'kpi', format: 'count', module: 'calls', better: 'down', metrics: ['calls_missed'], timing: 'period', hasDrill: true },
  { key: 'leaderboard_calls', label: 'Calls by person', description: 'Outbound calls made in the period, per person.', kind: 'bars', format: 'count', module: 'calls', metrics: ['calls_out'], timing: 'period', wide: true },
  // Visits
  { key: 'visits_booked', label: 'Site visits booked', description: 'Site visits scheduled in the period.', kind: 'kpi', format: 'count', module: 'visits', better: 'up', metrics: ['visits_booked'], timing: 'period' },
  { key: 'visits_done', label: 'Site visits done', description: 'Site visits completed with feedback in the period.', kind: 'kpi', format: 'count', module: 'visits', better: 'up', metrics: ['visits_done'], timing: 'period', hasDrill: true },
  { key: 'no_show_rate', label: 'Visit no-show rate', description: 'Visits where the client did not turn up, as a share of visits that were due.', kind: 'kpi', format: 'percent', module: 'visits', better: 'down', metrics: ['visits_no_show', 'visits_done'], timing: 'period' },
  { key: 'walk_ins', label: 'Walk-ins', description: 'Visitors checked in at the office kiosk.', kind: 'kpi', format: 'count', module: 'walk_ins', better: 'up', metrics: ['walk_ins'], timing: 'period' },
  { key: 'leaderboard_visits', label: 'Site visits by agent', description: 'Site visits completed in the period, per agent.', kind: 'bars', format: 'count', module: 'visits', metrics: ['visits_done'], timing: 'period', wide: true },
  { key: 'visits_today', label: 'Site visits today', description: 'Visits scheduled for today, in time order.', kind: 'list', format: 'count', module: 'visits', timing: 'now', wide: true },
  // Deals and closures
  { key: 'deals_won', label: 'Deals closed', description: 'Resale, rental and primary deals marked won in the period.', kind: 'kpi', format: 'count', module: 'deals', better: 'up', metrics: ['deals_won'], timing: 'period', hasDrill: true },
  { key: 'deal_value', label: 'Value closed', description: 'Total value of deals won in the period.', kind: 'kpi', format: 'inr', module: 'deals', better: 'up', metrics: ['deal_value_paise'], timing: 'period', hasDrill: true },
  { key: 'leaderboard_deals', label: 'Value closed by agent', description: 'Value of deals won in the period, per agent.', kind: 'bars', format: 'inr', module: 'deals', metrics: ['deal_value_paise'], timing: 'period', wide: true },
  { key: 'bookings', label: 'Bookings confirmed', description: 'New project bookings confirmed in the period.', kind: 'kpi', format: 'count', module: 'bookings', better: 'up', metrics: ['bookings'], timing: 'period', hasDrill: true },
  { key: 'booking_value', label: 'Booking value', description: 'Agreement value of bookings confirmed in the period.', kind: 'kpi', format: 'inr', module: 'bookings', better: 'up', metrics: ['booking_value_paise'], timing: 'period' },
  // Rentals and inventory
  { key: 'leases_started', label: 'Leases started', description: 'Leave and licence agreements that started in the period.', kind: 'kpi', format: 'count', module: 'leases', better: 'up', metrics: ['leases_started'], timing: 'period' },
  { key: 'leases_expiring', label: 'Leases ending in 90 days', description: 'Active leases that end in the next 90 days and are up for renewal.', kind: 'kpi', format: 'count', module: 'leases', timing: 'now', hasDrill: true },
  { key: 'listings_new', label: 'New listings', description: 'Listings added in the period.', kind: 'kpi', format: 'count', module: 'listings', better: 'up', metrics: ['listings_new'], timing: 'period' },
  { key: 'inventory', label: 'Project inventory', description: 'Units in new projects by status, right now.', kind: 'bars', format: 'count', module: 'projects', timing: 'now', wide: true },
  // Money
  { key: 'brokerage', label: 'Brokerage earned', description: "The firm's commission that fell due in the period.", kind: 'kpi', format: 'inr', module: 'commissions', better: 'up', metrics: ['brokerage_paise'], timing: 'period' },
  { key: 'collections', label: 'Collections', description: 'Cleared payments received in the period.', kind: 'kpi', format: 'inr', module: 'payments', better: 'up', metrics: ['collections_paise'], timing: 'period', hasDrill: true },
  { key: 'receivables', label: 'Due from buyers', description: 'Demand letters raised and not yet paid, right now.', kind: 'kpi', format: 'inr', module: 'payments', better: 'down', timing: 'now', hasDrill: true },
  { key: 'commission_pipeline', label: 'Commission by status', description: 'Commission amounts by where they are in the cycle, right now.', kind: 'bars', format: 'inr', module: 'commissions', timing: 'now', wide: true },
  // Marketing
  { key: 'ad_spend', label: 'Ad spend', description: 'Spend imported from ad platforms for the period.', kind: 'kpi', format: 'inr', module: 'ads', metrics: ['ad_spend_paise'], timing: 'period' },
  { key: 'cost_per_lead', label: 'Cost per lead', description: 'Ad spend divided by new leads in the period.', kind: 'kpi', format: 'inr', module: 'ads', better: 'down', metrics: ['ad_spend_paise', 'leads_new'], timing: 'period' },
  { key: 'cost_per_visit', label: 'Cost per site visit', description: 'Ad spend divided by site visits done in the period.', kind: 'kpi', format: 'inr', module: 'ads', better: 'down', metrics: ['ad_spend_paise', 'visits_done'], timing: 'period' },
  // Work
  { key: 'tasks_done', label: 'Tasks done', description: 'Follow-ups and to-dos completed in the period.', kind: 'kpi', format: 'count', module: 'tasks', better: 'up', metrics: ['tasks_done'], timing: 'period' },
  { key: 'overdue_tasks', label: 'Overdue tasks', description: 'Open tasks past their due time, right now.', kind: 'kpi', format: 'count', module: 'tasks', better: 'down', timing: 'now', hasDrill: true },
];

export const TILES: Record<string, TileDef> = Object.fromEntries(defs.map((d) => [d.key, d]));
export const TILE_KEYS = defs.map((d) => d.key);

export function isTileKey(k: unknown): k is string {
  return typeof k === 'string' && Object.hasOwn(TILES, k);
}

export const DASHBOARDS: Record<DashboardKey, DashboardDef> = {
  director: {
    key: 'director', label: 'Director', description: 'The whole firm: demand, response, closures and money.',
    tiles: ['leads_new', 'win_rate', 'first_response', 'visits_done', 'deal_value', 'brokerage', 'collections', 'ad_spend', 'pipeline_funnel', 'leads_by_source', 'leaderboard_deals', 'leaderboard_visits', 'receivables', 'leases_expiring', 'sla_breaches', 'uncontacted'],
  },
  manager: {
    key: 'manager', label: 'Sales manager', description: 'Your team: response, visits, closures and what is slipping.',
    tiles: ['leads_new', 'first_response', 'sla_breaches', 'uncontacted', 'visits_done', 'no_show_rate', 'deals_won', 'overdue_tasks', 'pipeline_funnel', 'leaderboard_visits', 'leaderboard_calls', 'visits_today'],
  },
  agent: {
    key: 'agent', label: 'Agent', description: 'Your leads, visits and closures.',
    tiles: ['leads_new', 'visits_done', 'deals_won', 'deal_value', 'uncontacted', 'overdue_tasks', 'tasks_done', 'leases_expiring', 'visits_today', 'pipeline_funnel'],
  },
  caller: {
    key: 'caller', label: 'Caller', description: 'Your calling: dials, connects, talk time and visits booked.',
    tiles: ['calls_out', 'connect_rate', 'talk_time', 'calls_missed', 'first_response', 'visits_booked', 'overdue_tasks', 'uncontacted', 'leaderboard_calls'],
  },
  marketing: {
    key: 'marketing', label: 'Marketing', description: 'Spend, lead flow and what each lead and visit costs.',
    tiles: ['leads_new', 'ad_spend', 'cost_per_lead', 'cost_per_visit', 'win_rate', 'walk_ins', 'visits_booked', 'listings_new', 'leads_by_source', 'pipeline_funnel'],
  },
  accounts: {
    key: 'accounts', label: 'Accounts', description: 'Collections, brokerage, dues and bookings.',
    tiles: ['collections', 'brokerage', 'receivables', 'booking_value', 'bookings', 'leases_started', 'commission_pipeline', 'inventory', 'leases_expiring'],
  },
};

export const DASHBOARD_KEYS = Object.keys(DASHBOARDS) as DashboardKey[];

export function isDashboardKey(k: unknown): k is DashboardKey {
  return typeof k === 'string' && (DASHBOARD_KEYS as string[]).includes(k);
}

const ROLE_DEFAULT: Partial<Record<RoleKey, DashboardKey>> = {
  director: 'director',
  super_admin: 'director',
  sales_manager: 'manager',
  agent: 'agent',
  caller: 'caller',
  accounts: 'accounts',
};

/** The dashboard a role lands on, or null when the role has none. */
export function defaultDashboardFor(role: RoleKey): DashboardKey | null {
  return ROLE_DEFAULT[role] ?? null;
}

/** Directors (and super admins) can open any dashboard; everyone else sees their own. */
export function canSwitchDashboards(role: RoleKey): boolean {
  return role === 'director' || role === 'super_admin';
}
