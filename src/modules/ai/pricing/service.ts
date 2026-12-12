// Price suggestion for a listing from comparable listings in the same organisation. The numbers come from the data;
// the model (offline: the computed reasons) only words the explanation. Stored as a draft the agent can apply.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { assertAiQuota, complete, llmMode, LlmError, recordAiOutput, type LlmUsage } from '@/integrations/llm';
import type { Session } from '@/lib/auth/types';
import { can } from '@/lib/rbac';
import { suggestPrice, type Comparable, type PriceSuggestion, type Subject } from './compute';

export const PRICE_PROMPT_VERSION = 'price-v1';
type Row = Record<string, unknown>;

export interface PriceSuggestionResult {
  suggestion: PriceSuggestion | null;
  explanation: string;
  aiOutputId: string | null;
  listingCode: string;
}

async function loadSubject(tx: Tx, listingCodeOrId: string): Promise<(Subject & { id: string; type: string; mm: string | null; building: string | null; propertyType: string | null }) | null> {
  const isId = /^[0-9a-f-]{36}$/i.test(listingCodeOrId);
  const [r] = (await tx.execute(sql`
    select l.id, l.code, l.listing_type, l.carpet_sqft, l.bhk, l.price_paise, l.rent_paise_monthly, l.micro_market_id, l.building_id, l.property_type, mm.name as area
    from listings l left join micro_markets mm on mm.id = l.micro_market_id
    where l.deleted_at is null and ${isId ? sql`l.id = ${listingCodeOrId}::uuid` : sql`l.code = ${listingCodeOrId}`} limit 1`)) as unknown as Row[];
  if (!r) return null;
  const monthly = r.listing_type === 'rent' || r.listing_type === 'lease';
  const current = monthly ? r.rent_paise_monthly : r.price_paise;
  return {
    id: String(r.id), code: String(r.code), type: String(r.listing_type), monthly, carpetSqft: Number(r.carpet_sqft ?? 0), bhk: r.bhk == null ? null : Number(r.bhk),
    currentPaise: current == null ? null : Number(current), areaName: r.area == null ? null : String(r.area), mm: (r.micro_market_id as string | null) ?? null,
    building: (r.building_id as string | null) ?? null, propertyType: (r.property_type as string | null) ?? null,
  };
}

async function loadComps(tx: Tx, s: NonNullable<Awaited<ReturnType<typeof loadSubject>>>): Promise<Comparable[]> {
  const amount = s.monthly ? sql.raw('l.rent_paise_monthly') : sql.raw('l.price_paise');
  const rows = (await tx.execute(sql`
    select l.code, l.bhk, l.carpet_sqft, ${amount} as amount, l.status,
      (l.building_id is not distinct from ${s.building}::uuid and ${s.building}::uuid is not null) as same_building,
      (l.micro_market_id is not distinct from ${s.mm}::uuid) as same_area
    from listings l
    where l.deleted_at is null and l.id <> ${s.id}::uuid and l.listing_type = ${s.type}
      and l.status in ('available','under_offer','sold','rented','on_hold')
      and ${amount} is not null and l.carpet_sqft between ${Math.floor(s.carpetSqft * 0.6)} and ${Math.ceil(s.carpetSqft * 1.5)}
      and (${s.propertyType}::text is null or l.property_type::text = ${s.propertyType}::text)
      and (${s.bhk}::int is null or l.bhk is null or abs(l.bhk - ${s.bhk}::int) <= 1)
    order by (l.micro_market_id is not distinct from ${s.mm}::uuid) desc, abs(l.carpet_sqft - ${s.carpetSqft}) limit 30`)) as unknown as Row[];
  // Prefer the same area when it has enough evidence.
  const all = rows.map((r) => ({
    code: String(r.code), bhk: r.bhk == null ? null : Number(r.bhk), carpetSqft: Number(r.carpet_sqft), amountPaise: Number(r.amount), status: String(r.status),
    sameBuilding: !!r.same_building, sameArea: !!r.same_area,
  }));
  const local = all.filter((c) => c.sameArea);
  return local.length >= 3 ? local : all;
}

export async function suggestListingPriceTx(tx: Tx, session: Session, listing: string): Promise<PriceSuggestionResult | null> {
  if (!can(session, 'listings', 'view')) return null;
  const s = await loadSubject(tx, listing);
  if (!s) return null;
  if (llmMode() === 'live') await assertAiQuota(tx, session.orgId);
  const comps = await loadComps(tx, s);
  const suggestion = suggestPrice(s, comps);
  const offline = suggestion ? suggestion.reasons.join(' ') : 'Not enough comparable listings with a carpet area and a price to suggest a figure yet.';
  let explanation = offline;
  let usage: LlmUsage = { provider: 'mock', model: 'rules', tokensIn: 0, tokensOut: 0, latencyMs: 0, promptVersion: PRICE_PROMPT_VERSION };
  if (suggestion) {
    try {
      const r = await complete(
        {
          task: 'price_suggestion', promptVersion: PRICE_PROMPT_VERSION, effort: 'low', maxTokens: 300,
          system: 'Explain a listing price suggestion to a Mumbai broker in three short sentences. Use only the numbers given. Indian number format. No dashes as punctuation.',
          prompt: JSON.stringify({ listing: s.code, monthly: s.monthly, carpetSqft: s.carpetSqft, suggestion: { ...suggestion, comps: undefined } }),
        },
        { mock: () => offline },
      );
      explanation = r.text.trim() || offline;
      usage = r;
    } catch (err) {
      if (err instanceof LlmError && err.code === 'rate_limited') throw err;
    }
  }
  const aiOutputId = await recordAiOutput(tx, {
    orgId: session.orgId, userId: session.userId, kind: 'price_suggestion', subjectType: 'listing', subjectId: s.id, usage,
    output: { suggestion, explanation }, inputRefs: [{ table: 'listings', id: s.id, fields: ['carpet_sqft', 'price_paise', 'rent_paise_monthly'] }],
  });
  return { suggestion, explanation, aiOutputId, listingCode: s.code };
}

export async function suggestListingPrice(session: Session, listing: string): Promise<PriceSuggestionResult | null> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => suggestListingPriceTx(tx, session, listing));
}
