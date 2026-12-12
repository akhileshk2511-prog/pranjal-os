// Plain-language search: text -> NlQuery (LLM with a deterministic offline parser) -> typed filters -> existing
// queries. The model never writes SQL; it only fills a zod-validated object whose values are bound as parameters.
import 'server-only';
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { contacts, leads, microMarkets, stages, users } from '@/db/schema';
import { assertAiQuota, json, llmMode, LlmError, recordAiOutput, type LlmUsage } from '@/integrations/llm';
import type { Session } from '@/lib/auth/types';
import { can } from '@/lib/rbac';
import { leadVisibleWhere } from '@/modules/leads/detail/access';
import { listListings } from '@/modules/listings/queries';
import { listFiltersInput, type ListFilters } from '@/modules/listings/schema';
import type { ListingRow } from '@/modules/listings/types';
import { describeNlQuery, parseNlQuery, type AreaRef } from './parse';
import { leadSearchSchema, nlQuerySchema, type LeadSearch, type NlChip, type NlQuery } from './schema';

export const NL_SEARCH_PROMPT_VERSION = 'nl-search-v1';

export async function loadAreas(tx: Tx): Promise<AreaRef[]> {
  return tx.select({ id: microMarkets.id, name: microMarkets.name, slug: microMarkets.slug }).from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.name));
}

function promptFor(text: string, areas: AreaRef[]): { system: string; prompt: string } {
  return {
    system: [
      'You turn a Mumbai real estate team member\'s search into a filter object for their CRM.',
      'Only fill fields the text clearly asks for. Money is in whole rupees (1 lakh = 100000, 1 crore = 10000000).',
      'For rentals the amount is the monthly rent. Use target "leads" when they are looking for people (leads, enquiries, clients, buyers, tenants), else "listings".',
      `Areas must be spelt exactly as one of: ${areas.map((a) => a.name).join(', ')}.`,
      'Put a building or person name that is left over into keywords. Never invent values.',
    ].join(' '),
    prompt: `Search: ${text}`,
  };
}

/** Text to a validated NlQuery. Falls back to the offline parser if a live answer is refused or malformed. */
export async function interpretNl(tx: Tx, text: string, areas: AreaRef[]): Promise<{ query: NlQuery; usage: LlmUsage; fallback: boolean }> {
  const parsed = parseNlQuery(text, areas);
  const p = promptFor(text, areas);
  try {
    const r = await json({ task: 'nl_search', promptVersion: NL_SEARCH_PROMPT_VERSION, system: p.system, prompt: p.prompt, maxTokens: 600, effort: 'low' }, { schema: nlQuerySchema, mock: () => parsed });
    const known = new Set(areas.map((a) => a.name));
    return { query: { ...r.data, areas: r.data.areas.filter((a) => known.has(a)) }, usage: r, fallback: false };
  } catch (err) {
    if (err instanceof LlmError && err.code === 'rate_limited') throw err;
    void tx;
    return { query: parsed, usage: { provider: 'mock', model: 'parser', tokensIn: 0, tokensOut: 0, latencyMs: 0, promptVersion: NL_SEARCH_PROMPT_VERSION }, fallback: true };
  }
}

const ACTIVE_STATUSES = ['available', 'on_hold', 'under_offer'] as const;

export function toListFilters(q: NlQuery, areas: AreaRef[], limit = 50): ListFilters {
  const ids = q.areas.map((n) => areas.find((a) => a.name === n)?.id).filter((x): x is string => !!x);
  return listFiltersInput.parse({
    q: q.keywords ?? undefined,
    type: q.listingTypes.length ? q.listingTypes : undefined,
    status: [...ACTIVE_STATUSES],
    propertyType: q.propertyTypes.length ? q.propertyTypes : undefined,
    microMarketId: ids.length ? ids : undefined,
    bhk: q.bhk.length ? q.bhk : undefined,
    furnishing: q.furnishing.length ? q.furnishing : undefined,
    minPaise: q.minRupees != null ? q.minRupees * 100 : undefined,
    maxPaise: q.maxRupees != null ? q.maxRupees * 100 : undefined,
    limit,
  });
}

export function toLeadSearch(q: NlQuery, areas: AreaRef[], limit = 50): LeadSearch {
  const ids = q.areas.map((n) => areas.find((a) => a.name === n)?.id).filter((x): x is string => !!x);
  return leadSearchSchema.parse({
    temperature: q.temperature,
    status: q.leadStatus,
    intent: q.intent,
    microMarketIds: ids,
    bhk: q.bhk,
    minBudgetPaise: q.minRupees != null ? q.minRupees * 100 : null,
    maxBudgetPaise: q.maxRupees != null ? q.maxRupees * 100 : null,
    mine: q.mine,
    createdWithinDays: q.createdWithinDays,
    quietForDays: q.quietForDays,
    q: q.keywords,
    limit,
  });
}

export interface LeadHit {
  id: string;
  code: string;
  name: string;
  stageName: string | null;
  status: string;
  temperature: string;
  intent: string;
  budgetPaise: number | null;
  monthly: boolean;
  ownerName: string | null;
  lastActivityAt: string | null;
  createdAt: string;
}

/** Leads matching a typed search, inside the session's record visibility. Phones and emails are never returned. */
export async function searchLeadsTx(tx: Tx, session: Session, f: LeadSearch, now = new Date()): Promise<LeadHit[]> {
  if (!can(session, 'leads', 'view')) return [];
  const w: SQL[] = [leadVisibleWhere(session)];
  if (f.temperature.length) w.push(inArray(leads.temperature, f.temperature));
  if (f.status.length) w.push(inArray(leads.status, f.status));
  else w.push(inArray(leads.status, ['new', 'open']));
  if (f.intent.length) w.push(inArray(leads.intent, f.intent));
  if (f.microMarketIds.length) w.push(sql`${leads.microMarketIds} && ${`{${f.microMarketIds.join(',')}}`}::uuid[]`);
  if (f.bhk.length) {
    const lo = Math.min(...f.bhk);
    const hi = Math.max(...f.bhk);
    w.push(sql`(${leads.bhkMin} is null or ${leads.bhkMin} <= ${hi === 4 ? 99 : hi}) and (${leads.bhkMax} is null or ${leads.bhkMax} >= ${lo})`);
  }
  const amount = sql`coalesce(${leads.budgetMaxPaise}, ${leads.rentMaxPaise})`;
  if (f.minBudgetPaise != null) w.push(sql`${amount} >= ${f.minBudgetPaise}`);
  if (f.maxBudgetPaise != null) w.push(sql`${amount} <= ${f.maxBudgetPaise}`);
  if (f.mine) w.push(eq(leads.ownerUserId, session.userId));
  if (f.createdWithinDays) w.push(gte(leads.createdAt, new Date(now.getTime() - f.createdWithinDays * 86_400_000)));
  if (f.quietForDays) w.push(lte(sql`coalesce(${leads.lastActivityAt}, ${leads.createdAt})`, new Date(now.getTime() - f.quietForDays * 86_400_000)));
  if (f.q) {
    const like = `%${f.q.replace(/[%_]/g, '')}%`;
    w.push(or(ilike(contacts.fullName, like), ilike(leads.code, like)) as SQL);
  }
  const rows = await tx
    .select({
      id: leads.id, code: leads.code, name: contacts.fullName, stageName: stages.name, status: leads.status, temperature: leads.temperature, intent: leads.intent,
      budget: leads.budgetMaxPaise, rent: leads.rentMaxPaise, ownerName: users.fullName, lastActivityAt: leads.lastActivityAt, createdAt: leads.createdAt,
    })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .leftJoin(stages, eq(stages.id, leads.stageId))
    .leftJoin(users, eq(users.id, leads.ownerUserId))
    .where(and(...w))
    .orderBy(desc(leads.score), desc(leads.createdAt))
    .limit(f.limit);
  return rows.map((r) => ({
    id: r.id, code: r.code, name: r.name, stageName: r.stageName, status: r.status, temperature: r.temperature, intent: r.intent,
    budgetPaise: r.budget ?? r.rent ?? null, monthly: r.budget == null && r.rent != null, ownerName: r.ownerName,
    lastActivityAt: r.lastActivityAt ? r.lastActivityAt.toISOString() : null, createdAt: r.createdAt.toISOString(),
  }));
}

export interface NlSearchResult {
  text: string;
  query: NlQuery;
  chips: NlChip[];
  target: NlQuery['target'];
  listings: ListingRow[];
  leads: LeadHit[];
  ms: number;
  provider: string;
  fallback: boolean;
  aiOutputId: string | null;
}

/** Interprets and runs a search as the session. The interpretation is stored in ai_outputs so it can be reviewed. */
export async function runNlSearch(session: Session, text: string, opts: { target?: NlQuery['target']; limit?: number } = {}): Promise<NlSearchResult> {
  const t0 = performance.now();
  const clean = text.trim().slice(0, 300);
  const { query, usage, fallback, areas, aiOutputId, leadsOut } = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    if (llmMode() === 'live') await assertAiQuota(tx, session.orgId);
    const areas = await loadAreas(tx);
    const r = await interpretNl(tx, clean, areas);
    const q = opts.target ? { ...r.query, target: opts.target } : r.query;
    const leadsOut = q.target === 'leads' ? await searchLeadsTx(tx, session, toLeadSearch(q, areas, opts.limit ?? 50)) : [];
    const aiOutputId = await recordAiOutput(tx, {
      orgId: session.orgId, userId: session.userId, kind: 'nl_search', subjectType: null, subjectId: null, usage: r.usage,
      output: { text: clean, query: q, fallback: r.fallback }, status: 'auto_applied',
    });
    return { query: q, usage: r.usage, fallback: r.fallback, areas, aiOutputId, leadsOut };
  });
  const listings = query.target === 'listings' && can(session, 'listings', 'view') ? await listListings(session, toListFilters(query, areas, opts.limit ?? 50)) : [];
  return {
    text: clean, query, chips: describeNlQuery(query), target: query.target, listings, leads: leadsOut,
    ms: Math.round(performance.now() - t0), provider: usage.provider, fallback, aiOutputId,
  };
}
