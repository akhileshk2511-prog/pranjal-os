// Matching data access: SQL prefilter + TS scoring (service.ts), stored in `matches`.
// All functions take an org-scoped transaction (withOrg), so RLS applies.
import { and, desc, eq, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { contacts, leads, listings, matches, microMarkets, users } from '@/db/schema';
import {
  ALGORITHM_VERSION,
  LIMITS,
  listingTypesFor,
  rankMatches,
  type Intent,
  type ListingFacts,
  type MarketInfo,
  type MatchContext,
  type MatchResult,
  type RequirementFacts,
  type Segment,
} from './service';

const OPEN_LEAD_STATUSES = ['new', 'open'] as const;
const LISTABLE = ['available', 'on_hold'] as const;
const MATCHABLE_INTENTS: Intent[] = ['buy', 'invest', 'rent', 'lease'];

const listingCols = {
  id: listings.id,
  listingType: listings.listingType,
  status: listings.status,
  segment: listings.segment,
  propertyType: listings.propertyType,
  bhk: listings.bhk,
  carpetSqft: listings.carpetSqft,
  pricePaise: listings.pricePaise,
  rentPaiseMonthly: listings.rentPaiseMonthly,
  depositPaise: listings.depositPaise,
  microMarketId: listings.microMarketId,
  lat: listings.lat,
  lng: listings.lng,
  furnishing: listings.furnishing,
  parkingCount: listings.parkingCount,
  availableFrom: listings.availableFrom,
  petPolicy: listings.petPolicy,
  preferredTenants: listings.preferredTenants,
  projectId: listings.projectId,
};

const requirementCols = {
  id: leads.id,
  intent: leads.intent,
  segment: leads.segment,
  propertyTypes: leads.propertyTypes,
  bhkMin: leads.bhkMin,
  bhkMax: leads.bhkMax,
  carpetMinSqft: leads.carpetMinSqft,
  carpetMaxSqft: leads.carpetMaxSqft,
  budgetMinPaise: leads.budgetMinPaise,
  budgetMaxPaise: leads.budgetMaxPaise,
  rentMaxPaise: leads.rentMaxPaise,
  depositMaxPaise: leads.depositMaxPaise,
  microMarketIds: leads.microMarketIds,
  projectIds: leads.projectIds,
  moveInBy: leads.moveInBy,
  furnishing: leads.furnishing,
  parkingRequired: leads.parkingRequired,
  petsRequired: leads.petsRequired,
  tenantProfile: leads.tenantProfile,
};

type ListingRow = { [K in keyof typeof listingCols]: unknown };

function asListing(r: ListingRow): ListingFacts {
  return r as unknown as ListingFacts; // column types line up with ListingFacts; numerics use mode 'number'
}
function asRequirement(r: { [K in keyof typeof requirementCols]: unknown }): RequirementFacts {
  return r as unknown as RequirementFacts;
}

export async function loadMarkets(tx: Tx): Promise<Map<string, MarketInfo>> {
  const rows = await tx
    .select({
      id: microMarkets.id,
      slug: microMarkets.slug,
      name: microMarkets.name,
      parentId: microMarkets.parentId,
      lat: microMarkets.lat,
      lng: microMarkets.lng,
    })
    .from(microMarkets)
    .where(isNull(microMarkets.deletedAt));
  return new Map(rows.map((m) => [m.id, m]));
}

/** Intents that can be satisfied by a listing type (inverse of listingTypesFor). */
function intentsFor(listingType: ListingFacts['listingType'], segment: Segment): Intent[] {
  return MATCHABLE_INTENTS.filter((i) => listingTypesFor(i, segment).includes(listingType));
}

async function saveForListing(tx: Tx, orgId: string, listingId: string, results: MatchResult[]): Promise<void> {
  const keep = results.map((r) => r.requirementId);
  // Drop stale untouched matches; shared/interested ones stay for history.
  await tx
    .delete(matches)
    .where(
      and(
        eq(matches.listingId, listingId),
        eq(matches.status, 'new'),
        keep.length ? notInArray(matches.leadId, keep) : sql`true`,
      ),
    );
  await upsert(tx, orgId, results);
}

async function saveForRequirement(tx: Tx, orgId: string, leadId: string, results: MatchResult[]): Promise<void> {
  const keep = results.map((r) => r.listingId);
  await tx
    .delete(matches)
    .where(
      and(eq(matches.leadId, leadId), eq(matches.status, 'new'), keep.length ? notInArray(matches.listingId, keep) : sql`true`),
    );
  await upsert(tx, orgId, results);
}

async function upsert(tx: Tx, orgId: string, results: MatchResult[]): Promise<void> {
  for (let i = 0; i < results.length; i += 500) {
    const chunk = results.slice(i, i + 500);
    await tx
      .insert(matches)
      .values(
        chunk.map((r) => ({
          organisationId: orgId,
          listingId: r.listingId,
          leadId: r.requirementId,
          score: r.score,
          band: r.band,
          reasons: r.reasons,
          algorithmVersion: ALGORITHM_VERSION,
          computedAt: new Date(),
        })),
      )
      .onConflictDoUpdate({
        target: [matches.organisationId, matches.listingId, matches.leadId],
        set: {
          score: sql`excluded.score`,
          band: sql`excluded.band`,
          reasons: sql`excluded.reasons`,
          algorithmVersion: sql`excluded.algorithm_version`,
          computedAt: sql`excluded.computed_at`,
          deletedAt: sql`null`,
        },
      });
  }
}

export interface ComputeStats {
  candidates: number;
  matched: number;
  ms: number;
}

/** Recomputes every match for one listing. */
export async function computeForListing(tx: Tx, orgId: string, listingId: string, ctx?: MatchContext): Promise<ComputeStats> {
  const t0 = performance.now();
  const [row] = await tx.select(listingCols).from(listings).where(and(eq(listings.id, listingId), isNull(listings.deletedAt)));
  if (!row) {
    await tx.delete(matches).where(and(eq(matches.listingId, listingId), eq(matches.status, 'new')));
    return { candidates: 0, matched: 0, ms: performance.now() - t0 };
  }
  const l = asListing(row);
  const intents = intentsFor(l.listingType, l.segment);
  const rental = l.listingType === 'rent' || l.listingType === 'lease';
  const ask = rental ? l.rentPaiseMonthly : l.pricePaise;
  const cands =
    intents.length === 0 || !(LISTABLE as readonly string[]).includes(l.status)
      ? []
      : await tx
          .select(requirementCols)
          .from(leads)
          .where(
            and(
              isNull(leads.deletedAt),
              inArray(leads.status, [...OPEN_LEAD_STATUSES]),
              inArray(leads.intent, intents),
              eq(leads.segment, l.segment),
              sql`(cardinality(${leads.propertyTypes}) = 0 or ${l.propertyType}::property_type = any(${leads.propertyTypes}))`,
              ask == null
                ? sql`true`
                : rental
                  ? or(isNull(leads.rentMaxPaise), sql`${leads.rentMaxPaise} >= ${Math.floor(ask / (1 + LIMITS.budgetOverMax))}`)
                  : or(isNull(leads.budgetMaxPaise), sql`${leads.budgetMaxPaise} >= ${Math.floor(ask / (1 + LIMITS.budgetOverMax))}`),
            ),
          );
  const context = ctx ?? { markets: await loadMarkets(tx) };
  const results = rankMatches(
    cands.map((c) => [l, asRequirement(c)] as [ListingFacts, RequirementFacts]),
    context,
  );
  await saveForListing(tx, orgId, listingId, results);
  return { candidates: cands.length, matched: results.length, ms: performance.now() - t0 };
}

/** Recomputes every match for one requirement (lead). */
export async function computeForRequirement(tx: Tx, orgId: string, leadId: string, ctx?: MatchContext): Promise<ComputeStats> {
  const t0 = performance.now();
  const [row] = await tx.select(requirementCols).from(leads).where(and(eq(leads.id, leadId), isNull(leads.deletedAt)));
  const r = row ? asRequirement(row) : null;
  const types = r ? listingTypesFor(r.intent, r.segment) : [];
  if (!r || types.length === 0) {
    await tx.delete(matches).where(and(eq(matches.leadId, leadId), eq(matches.status, 'new')));
    return { candidates: 0, matched: 0, ms: performance.now() - t0 };
  }
  const rentalWanted = r.intent === 'rent' || r.intent === 'lease';
  const max = rentalWanted ? r.rentMaxPaise : r.budgetMaxPaise;
  const cands = await tx
    .select(listingCols)
    .from(listings)
    .where(
      and(
        isNull(listings.deletedAt),
        inArray(listings.status, [...LISTABLE]),
        inArray(listings.listingType, types),
        eq(listings.segment, r.segment),
        r.propertyTypes.length ? inArray(listings.propertyType, r.propertyTypes as never[]) : sql`true`,
        max == null
          ? sql`true`
          : rentalWanted
            ? or(isNull(listings.rentPaiseMonthly), sql`${listings.rentPaiseMonthly} <= ${Math.round(max * (1 + LIMITS.budgetOverMax))}`)
            : or(isNull(listings.pricePaise), sql`${listings.pricePaise} <= ${Math.round(max * (1 + LIMITS.budgetOverMax))}`),
        r.bhkMin != null || r.bhkMax != null
          ? or(
              isNull(listings.bhk),
              sql`${listings.bhk} between ${(r.bhkMin ?? r.bhkMax!) - LIMITS.bhkDiffMax} and ${(r.bhkMax ?? r.bhkMin!) + LIMITS.bhkDiffMax}`,
            )
          : sql`true`,
      ),
    );
  const context = ctx ?? { markets: await loadMarkets(tx) };
  const results = rankMatches(
    cands.map((c) => [asListing(c), r] as [ListingFacts, RequirementFacts]),
    context,
  );
  await saveForRequirement(tx, orgId, leadId, results);
  return { candidates: cands.length, matched: results.length, ms: performance.now() - t0 };
}

/** Recomputes everything for the org (seed, algorithm upgrades). */
export async function computeAll(tx: Tx, orgId: string): Promise<{ listings: number; matched: number; ms: number }> {
  const t0 = performance.now();
  const ctx = { markets: await loadMarkets(tx) };
  const ids = await tx
    .select({ id: listings.id })
    .from(listings)
    .where(and(isNull(listings.deletedAt), inArray(listings.status, [...LISTABLE])));
  let matched = 0;
  for (const { id } of ids) matched += (await computeForListing(tx, orgId, id, ctx)).matched;
  return { listings: ids.length, matched, ms: performance.now() - t0 };
}

export interface MatchRow {
  id: string;
  listingId: string | null;
  leadId: string;
  score: number;
  band: 'strong' | 'good' | 'fair';
  status: string;
  reasons: { code: string; label: string; delta: number; kind: 'plus' | 'minus' }[];
  computedAt: Date;
  sharedAt: Date | null;
  // lead side
  leadCode: string;
  contactId: string;
  contactName: string;
  leadOwnerName: string | null;
  intent: string;
  // listing side
  listingCode: string | null;
  listingTitle: string | null;
  listingType: string | null;
  listingPricePaise: number | null;
  listingRentPaise: number | null;
  listingBhk: number | null;
  listingCarpetSqft: number | null;
  microMarketName: string | null;
}

const matchSelect = {
  id: matches.id,
  listingId: matches.listingId,
  leadId: matches.leadId,
  score: matches.score,
  band: matches.band,
  status: matches.status,
  reasons: matches.reasons,
  computedAt: matches.computedAt,
  sharedAt: matches.sharedAt,
  leadCode: leads.code,
  contactId: contacts.id,
  contactName: contacts.fullName,
  leadOwnerName: users.fullName,
  intent: leads.intent,
  listingCode: listings.code,
  listingTitle: listings.title,
  listingType: listings.listingType,
  listingPricePaise: listings.pricePaise,
  listingRentPaise: listings.rentPaiseMonthly,
  listingBhk: listings.bhk,
  listingCarpetSqft: listings.carpetSqft,
  microMarketName: microMarkets.name,
};

function baseQuery(tx: Tx) {
  return tx
    .select(matchSelect)
    .from(matches)
    .innerJoin(leads, eq(leads.id, matches.leadId))
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .leftJoin(users, eq(users.id, leads.ownerUserId))
    .leftJoin(listings, eq(listings.id, matches.listingId))
    .leftJoin(microMarkets, eq(microMarkets.id, listings.microMarketId));
}

/** Stored matches for a listing, best first (buyers and tenants for this listing). */
export async function matchesForListing(tx: Tx, listingId: string, limit = 200): Promise<MatchRow[]> {
  return (await baseQuery(tx)
    .where(and(eq(matches.listingId, listingId), isNull(matches.deletedAt), isNull(leads.deletedAt), sql`${matches.status} <> 'dismissed'`))
    .orderBy(desc(matches.score))
    .limit(limit)) as MatchRow[];
}

/** Stored matches for a requirement (lead), best first (listings for this buyer or tenant). */
export async function matchesForRequirement(tx: Tx, leadId: string, limit = 200): Promise<MatchRow[]> {
  return (await baseQuery(tx)
    .where(
      and(
        eq(matches.leadId, leadId),
        isNull(matches.deletedAt),
        isNull(listings.deletedAt),
        sql`${matches.status} <> 'dismissed'`,
      ),
    )
    .orderBy(desc(matches.score))
    .limit(limit)) as MatchRow[];
}

export interface MatchOverviewRow {
  id: string;
  code: string;
  label: string;
  sub: string | null;
  strong: number;
  good: number;
  fair: number;
  best: number;
}

/** Listings (or requirements) with the most open matches, for the Matches page. */
export async function matchOverview(tx: Tx, side: 'listing' | 'requirement', limit = 50): Promise<MatchOverviewRow[]> {
  const open = and(isNull(matches.deletedAt), sql`${matches.status} <> 'dismissed'`);
  const counts = {
    strong: sql<number>`count(*) filter (where ${matches.band} = 'strong')::int`,
    good: sql<number>`count(*) filter (where ${matches.band} = 'good')::int`,
    fair: sql<number>`count(*) filter (where ${matches.band} = 'fair')::int`,
    best: sql<number>`max(${matches.score})::int`,
  };
  if (side === 'listing') {
    return tx
      .select({ id: listings.id, code: listings.code, label: listings.title, sub: microMarkets.name, ...counts })
      .from(matches)
      .innerJoin(listings, eq(listings.id, matches.listingId))
      .leftJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
      .where(and(open, isNull(listings.deletedAt)))
      .groupBy(listings.id, microMarkets.name)
      .orderBy(desc(counts.strong), desc(counts.best))
      .limit(limit);
  }
  return tx
    .select({ id: leads.id, code: leads.code, label: contacts.fullName, sub: leads.intent, ...counts })
    .from(matches)
    .innerJoin(leads, eq(leads.id, matches.leadId))
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .where(and(open, isNull(leads.deletedAt)))
    .groupBy(leads.id, contacts.fullName)
    .orderBy(desc(counts.strong), desc(counts.best))
    .limit(limit);
}

/** Resolves a listing code (PP-R-1001) or lead code (L-10001) to its id. */
export async function resolveMatchSubject(tx: Tx, side: 'listing' | 'requirement', code: string): Promise<{ id: string; code: string; label: string } | null> {
  if (side === 'listing') {
    const [r] = await tx.select({ id: listings.id, code: listings.code, label: listings.title }).from(listings).where(and(eq(listings.code, code), isNull(listings.deletedAt))).limit(1);
    return r ?? null;
  }
  const [r] = await tx
    .select({ id: leads.id, code: leads.code, label: contacts.fullName })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .where(and(eq(leads.code, code), isNull(leads.deletedAt)))
    .limit(1);
  return r ?? null;
}
