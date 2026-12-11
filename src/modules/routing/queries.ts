// DB loaders for routing. Every function takes an org-scoped transaction (RLS applies).
import { and, asc, eq, gte, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { holidays, leadSources, leads, microMarkets, organisations, routingRules, routingState, teams } from '@/db/schema';
import { DEFAULT_HOURS, istParts, type Calendar, type Holiday, type WorkingHoursInput } from './time';
import type { Candidate, LeadFacts, Rule, RuleConditions, RuleState, Strategy } from './types';

export interface OrgRoutingSettings {
  fallbackUserId: string | null;
  slaMinutes: number;
}

export const DEFAULT_SLA_MINUTES = 5;

export async function loadRules(tx: Tx): Promise<Rule[]> {
  const rows = await tx.select().from(routingRules).where(isNull(routingRules.deletedAt)).orderBy(asc(routingRules.priority));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    priority: r.priority,
    isActive: r.isActive,
    conditions: (r.conditions ?? {}) as RuleConditions,
    strategy: r.strategy as Strategy,
    targetUserId: r.targetUserId,
    targetTeamId: r.targetTeamId,
    targetUserIds: r.targetUserIds ?? [],
    weights: r.weights ?? null,
    respectAvailability: r.respectAvailability,
    stickiness: r.stickiness,
    capPerUser: r.capPerUser,
    fallbackUserId: r.fallbackUserId,
    slaMinutes: r.slaMinutes,
    escalation: r.escalation ?? [],
  }));
}

/** Every active staff member with load and last assignment, in one query. */
export async function loadCandidates(tx: Tx): Promise<Candidate[]> {
  const rows = await tx.execute<{
    id: string;
    name: string;
    role_key: string;
    is_active: boolean;
    availability: Candidate['availability'];
    languages: string[] | null;
    territory_ids: string[] | null;
    skills: string[] | null;
    team_ids: string[] | null;
    manager_id: string | null;
    open_leads: number;
    last_assigned_at: string | null;
  }>(sql`
    select u.id, u.full_name as name, r.key as role_key, u.is_active, u.availability,
      u.languages, u.territory_ids, u.skills, u.manager_id,
      coalesce((select array_agg(tm.team_id) from team_members tm where tm.user_id = u.id and tm.deleted_at is null), '{}') as team_ids,
      (select count(*)::int from leads l where l.owner_user_id = u.id and l.status in ('new','open') and l.deleted_at is null) as open_leads,
      (select max(a.created_at) from assignment_log a where a.to_user_id = u.id) as last_assigned_at
    from users u join roles r on r.id = u.role_id
    where u.deleted_at is null`);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    roleKey: r.role_key,
    isActive: r.is_active,
    availability: r.availability,
    languages: r.languages ?? [],
    territoryIds: r.territory_ids ?? [],
    skills: r.skills ?? [],
    teamIds: r.team_ids ?? [],
    managerId: r.manager_id,
    openLeads: Number(r.open_leads),
    lastAssignedAt: r.last_assigned_at ? new Date(r.last_assigned_at).getTime() : null,
  }));
}

export async function loadStates(tx: Tx): Promise<Record<string, RuleState>> {
  const rows = await tx.select().from(routingState);
  return Object.fromEntries(rows.map((r) => [r.ruleId, { cursor: r.cursor, lastAssignedUserId: r.lastAssignedUserId }]));
}

export async function saveState(tx: Tx, orgId: string, ruleId: string, s: RuleState): Promise<void> {
  await tx
    .insert(routingState)
    .values({ organisationId: orgId, ruleId, cursor: s.cursor, lastAssignedUserId: s.lastAssignedUserId })
    .onConflictDoUpdate({ target: routingState.ruleId, set: { cursor: s.cursor, lastAssignedUserId: s.lastAssignedUserId, updatedAt: new Date() } });
}

/** Org working hours, the next 60 days of holidays and routing defaults. */
export async function loadCalendar(tx: Tx, orgId: string, now: Date = new Date()): Promise<{ cal: Calendar; settings: OrgRoutingSettings }> {
  const [org] = await tx.select({ settings: organisations.settings }).from(organisations).where(eq(organisations.id, orgId)).limit(1);
  const s = (org?.settings ?? {}) as { workingHours?: WorkingHoursInput; routing?: Partial<OrgRoutingSettings> };
  const today = istParts(now).date;
  const hol = await tx
    .select({ date: holidays.date, name: holidays.name, startsAt: holidays.startsAt, endsAt: holidays.endsAt })
    .from(holidays)
    .where(and(isNull(holidays.deletedAt), gte(holidays.date, today)));
  const hs: Holiday[] = hol.map((h) => ({ date: String(h.date), name: h.name, startsAt: h.startsAt ? String(h.startsAt).slice(0, 5) : null, endsAt: h.endsAt ? String(h.endsAt).slice(0, 5) : null }));
  return {
    cal: { hours: { ...DEFAULT_HOURS, ...(s.workingHours ?? {}) }, holidays: hs },
    settings: { fallbackUserId: s.routing?.fallbackUserId ?? null, slaMinutes: s.routing?.slaMinutes ?? DEFAULT_SLA_MINUTES },
  };
}

export async function leadFacts(tx: Tx, leadId: string, at: Date = new Date()): Promise<(LeadFacts & { contactId: string; ownerUserId: string | null; code: string; name: string }) | null> {
  const rows = await tx.execute<{
    contact_id: string;
    owner_user_id: string | null;
    code: string;
    name: string | null;
    source_id: string | null;
    source_key: string | null;
    source_name: string | null;
    campaign_id: string | null;
    intent: string | null;
    micro_market_ids: string[] | null;
    project_ids: string[] | null;
    budget_max_paise: string | null;
    rent_max_paise: string | null;
    language: string | null;
    is_nri: boolean;
  }>(sql`
    select l.contact_id, l.owner_user_id, l.code, c.full_name as name, l.source_id, s.key as source_key, s.name as source_name,
      l.campaign_id, l.intent, l.micro_market_ids, l.project_ids, l.budget_max_paise, l.rent_max_paise, l.language, l.is_nri
    from ${leads} l
    left join ${leadSources} s on s.id = l.source_id
    left join contacts c on c.id = l.contact_id
    where l.id = ${leadId}
    limit 1`);
  const r = rows[0];
  if (!r) return null;
  const budget = r.budget_max_paise ?? r.rent_max_paise;
  return {
    contactId: r.contact_id,
    ownerUserId: r.owner_user_id,
    code: r.code,
    name: r.name ?? 'Lead',
    sourceId: r.source_id,
    sourceKey: r.source_key,
    sourceName: r.source_name,
    campaignId: r.campaign_id,
    intent: r.intent,
    microMarketIds: r.micro_market_ids ?? [],
    projectIds: r.project_ids ?? [],
    budgetPaise: budget == null ? null : Number(budget),
    language: r.language,
    isNri: !!r.is_nri,
    at,
  };
}

export interface RoutingOptions {
  sources: { id: string; key: string; name: string }[];
  microMarkets: { id: string; name: string }[];
  users: { id: string; name: string; roleKey: string; availability: string }[];
  teams: { id: string; name: string }[];
}

export async function routingOptions(tx: Tx): Promise<RoutingOptions> {
  const [src, mm, us, tm] = await Promise.all([
    tx.select({ id: leadSources.id, key: leadSources.key, name: leadSources.name }).from(leadSources).where(isNull(leadSources.deletedAt)).orderBy(asc(leadSources.name)),
    tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.name)),
    tx.execute<{ id: string; name: string; role_key: string; availability: string }>(sql`
      select u.id, u.full_name as name, r.key as role_key, u.availability from users u join roles r on r.id = u.role_id
      where u.deleted_at is null and u.is_active order by u.full_name`),
    tx.select({ id: teams.id, name: teams.name }).from(teams).where(isNull(teams.deletedAt)).orderBy(asc(teams.name)),
  ]);
  return {
    sources: src,
    microMarkets: mm,
    users: us.map((u) => ({ id: u.id, name: u.name, roleKey: u.role_key, availability: u.availability })),
    teams: tm,
  };
}


export interface AssignStats {
  count7d: number;
  avgMs: number | null;
  p95Ms: number | null;
  avgSeconds: number | null;
}

export async function assignStats(tx: Tx): Promise<AssignStats> {
  // Decision time is what the engine itself measured (activities.meta.ms), not the whole capture transaction.
  const [r] = (await tx.execute<{ n: number; avg_ms: number | null; p95_ms: number | null; avg_s: number | null }>(sql`
    select count(*)::int as n,
      round(avg((meta->>'ms')::numeric))::int as avg_ms,
      round(percentile_cont(0.95) within group (order by (meta->>'ms')::numeric))::int as p95_ms,
      (select round(avg(time_to_assign_seconds))::int from leads where assigned_at > now() - interval '7 days' and time_to_assign_seconds is not null) as avg_s
    from activities where type = 'assignment' and created_at > now() - interval '7 days' and meta ? 'ms'`)) as unknown as { n: number; avg_ms: number | null; p95_ms: number | null; avg_s: number | null }[];
  return { count7d: Number(r?.n ?? 0), avgMs: r?.avg_ms ?? null, p95Ms: r?.p95_ms ?? null, avgSeconds: r?.avg_s ?? null };
}

/** Everything the routing settings screen needs, in one transaction. */
export async function routingPageData(tx: Tx, orgId: string) {
  const rules = await loadRules(tx);
  const options = await routingOptions(tx);
  const { settings } = await loadCalendar(tx, orgId);
  const stats = await assignStats(tx);
  return { rules, options, defaults: { fallbackUserId: settings.fallbackUserId, slaMinutes: settings.slaMinutes }, stats };
}
