// Matching engine v1 (pure, no I/O). Scores one listing against one requirement (a lead's requirement card).
// Hard filters remove impossible pairs; soft scores add up to 100. Bands: Strong 80+, Good 60+, Fair 40+.
// Every point gained or lost carries a plain reason, e.g. "₹5L over budget", "2 km from preferred area".
import type { MatchReason } from '@/db/schema/matching';
import { areAdjacent, formatKm, haversineKm, type LatLng } from './geo';

export const ALGORITHM_VERSION = 1;

export type Band = 'strong' | 'good' | 'fair';
export type Intent = 'buy' | 'rent' | 'lease' | 'invest' | 'sell' | 'let_out';
export type Segment = 'residential' | 'commercial';

export interface ListingFacts {
  id: string;
  listingType: 'resale' | 'rent' | 'lease' | 'new_project' | 'pre_leased' | 'redevelopment';
  status: string;
  segment: Segment;
  propertyType: string;
  bhk: number | null;
  carpetSqft: number | null;
  pricePaise: number | null;
  rentPaiseMonthly: number | null;
  depositPaise: number | null;
  microMarketId: string;
  lat: number | null;
  lng: number | null;
  furnishing: string | null;
  parkingCount: number | null;
  /** ISO date (yyyy-mm-dd) */
  availableFrom: string | null;
  petPolicy: 'allowed' | 'not_allowed' | 'negotiable' | null;
  preferredTenants: string[];
  projectId: string | null;
}

export interface RequirementFacts {
  /** lead id: requirements live on the lead record */
  id: string;
  intent: Intent;
  segment: Segment;
  propertyTypes: string[];
  bhkMin: number | null;
  bhkMax: number | null;
  carpetMinSqft: number | null;
  carpetMaxSqft: number | null;
  budgetMinPaise: number | null;
  budgetMaxPaise: number | null;
  rentMaxPaise: number | null;
  depositMaxPaise: number | null;
  microMarketIds: string[];
  projectIds: string[];
  /** ISO date */
  moveInBy: string | null;
  furnishing: string[];
  parkingRequired: number | null;
  petsRequired: boolean | null;
  tenantProfile: string | null;
}

export interface MarketInfo {
  id: string;
  slug: string;
  name: string;
  parentId: string | null;
  lat: number | null;
  lng: number | null;
}

export interface MatchContext {
  markets: Map<string, MarketInfo>;
  /** Clock for availability checks (tests pass a fixed date). */
  today?: string;
}

export interface MatchResult {
  listingId: string;
  requirementId: string;
  score: number;
  band: Band;
  reasons: MatchReason[];
}

/** Tunables. Weights add up to 100. */
export const WEIGHTS = {
  budget: 30,
  location: 25,
  bhk: 15,
  carpet: 10,
  type: 5,
  furnishing: 5,
  parking: 4,
  availability: 4,
  pets: 2,
} as const;

export const LIMITS = {
  /** Above this share over budget the pair is dropped. */
  budgetOverMax: 0.25,
  /** BHK difference beyond this is dropped. */
  bhkDiffMax: 1,
  /** Beyond this distance from every preferred area the pair is dropped. */
  distanceMaxKm: 6,
  /** Pairs under this score are not stored. */
  minScore: 40,
} as const;

const LISTABLE_STATUSES = new Set(['available', 'on_hold']);

/** Which listing types satisfy an intent. */
export function listingTypesFor(intent: Intent, segment: Segment): ListingFacts['listingType'][] {
  switch (intent) {
    case 'buy':
      return ['resale', 'new_project', 'redevelopment'];
    case 'invest':
      return ['resale', 'new_project', 'pre_leased', 'redevelopment'];
    case 'rent':
      return segment === 'commercial' ? ['rent', 'lease'] : ['rent'];
    case 'lease':
      return ['lease', 'rent'];
    default:
      return []; // sell / let_out are owner-side intents, never matched to listings
  }
}

const isRental = (t: ListingFacts['listingType']) => t === 'rent' || t === 'lease';

/** "₹5L", "₹1.2Cr", "₹8K" (compact, no space, used inside reason labels). */
export function compactINR(paise: number): string {
  const r = Math.abs(paise) / 100;
  const trim = (n: number, d: number) => Number(n.toFixed(d)).toString();
  if (r >= 1_00_00_000) return `₹${trim(r / 1_00_00_000, 2)}Cr`;
  if (r >= 1_00_000) return `₹${trim(r / 1_00_000, 1)}L`;
  if (r >= 1000) return `₹${trim(r / 1000, 0)}K`;
  return `₹${Math.round(r)}`;
}

const FURNISHING_LABEL: Record<string, string> = {
  unfurnished: 'Unfurnished',
  semi_furnished: 'Semi furnished',
  fully_furnished: 'Fully furnished',
  bare_shell: 'Bare shell',
  warm_shell: 'Warm shell',
  plug_and_play: 'Plug and play',
};

const plus = (code: string, label: string, delta: number): MatchReason => ({ code, label, delta, kind: 'plus' });
const minus = (code: string, label: string, delta: number): MatchReason => ({ code, label, delta: -Math.abs(delta), kind: 'minus' });

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

function bhkLabel(n: number): string {
  return n === 0.5 ? '1 RK' : `${Number.isInteger(n) ? n : n.toFixed(1)} BHK`;
}

export function bandFor(score: number): Band | null {
  if (score >= 80) return 'strong';
  if (score >= 60) return 'good';
  if (score >= LIMITS.minScore) return 'fair';
  return null;
}

/**
 * Scores one pair. Returns null when a hard filter fails or the score is under the Fair threshold.
 */
export function scoreMatch(l: ListingFacts, r: RequirementFacts, ctx: MatchContext): MatchResult | null {
  // ---- hard filters ----
  if (!LISTABLE_STATUSES.has(l.status)) return null;
  if (!listingTypesFor(r.intent, r.segment).includes(l.listingType)) return null;
  if (l.segment !== r.segment) return null;
  if (r.propertyTypes.length > 0 && !r.propertyTypes.includes(l.propertyType)) return null;
  if (r.projectIds.length > 0 && l.projectId && !r.projectIds.includes(l.projectId) && l.listingType === 'new_project') {
    return null;
  }

  const reasons: MatchReason[] = [];
  let score = 0;
  const rental = isRental(l.listingType);

  // ---- budget (30) ----
  const ask = rental ? l.rentPaiseMonthly : l.pricePaise;
  const max = rental ? r.rentMaxPaise : r.budgetMaxPaise;
  const min = rental ? null : r.budgetMinPaise;
  const per = rental ? '/month' : '';
  if (ask == null || max == null) {
    score += ask == null && max != null ? WEIGHTS.budget / 2 : WEIGHTS.budget;
    if (ask == null && max != null) reasons.push(minus('price_unknown', 'Price not set', WEIGHTS.budget / 2));
  } else if (ask > max) {
    const over = (ask - max) / max;
    if (over > LIMITS.budgetOverMax) return null;
    const pts = Math.round(WEIGHTS.budget * (1 - over / LIMITS.budgetOverMax) * 0.7);
    score += pts;
    reasons.push(minus('over_budget', `${compactINR(ask - max)}${per} over budget`, WEIGHTS.budget - pts));
  } else {
    score += WEIGHTS.budget;
    const under = max - ask;
    if (min != null && ask < min) {
      reasons.push(plus('under_budget', `${compactINR(min - ask)} below the budget range`, WEIGHTS.budget));
    } else if (under / max >= 0.05) {
      reasons.push(plus('under_budget', `${compactINR(under)}${per} under budget`, WEIGHTS.budget));
    } else {
      reasons.push(plus('within_budget', 'Within budget', WEIGHTS.budget));
    }
  }
  if (rental && l.depositPaise != null && r.depositMaxPaise != null && l.depositPaise > r.depositMaxPaise) {
    const d = Math.min(6, Math.round(((l.depositPaise - r.depositMaxPaise) / r.depositMaxPaise) * 10));
    score -= d;
    reasons.push(minus('deposit_high', `Deposit ${compactINR(l.depositPaise - r.depositMaxPaise)} above limit`, d));
  }

  // ---- location (25) ----
  const market = ctx.markets.get(l.microMarketId);
  if (r.microMarketIds.length === 0 || !market) {
    score += WEIGHTS.location;
  } else {
    const preferred = r.microMarketIds.map((id) => ctx.markets.get(id)).filter((m): m is MarketInfo => !!m);
    const exact = preferred.find((p) => p.id === market.id || p.id === market.parentId);
    const adjacent = exact ? undefined : preferred.find((p) => areAdjacent(p.slug, market.slug));
    if (exact) {
      score += WEIGHTS.location;
      reasons.push(plus('in_area', `In ${market.name}`, WEIGHTS.location));
    } else if (adjacent) {
      const pts = Math.round(WEIGHTS.location * 0.72);
      score += pts;
      reasons.push(minus('next_to_area', `Next to ${adjacent.name}`, WEIGHTS.location - pts));
    } else {
      const here: LatLng | null =
        l.lat != null && l.lng != null ? { lat: l.lat, lng: l.lng } : market.lat != null && market.lng != null ? { lat: market.lat, lng: market.lng } : null;
      const dists = here
        ? preferred.filter((p) => p.lat != null && p.lng != null).map((p) => haversineKm(here, { lat: p.lat!, lng: p.lng! }))
        : [];
      if (dists.length === 0) {
        score += Math.round(WEIGHTS.location / 2);
        reasons.push(minus('outside_area', `In ${market.name}, outside preferred areas`, WEIGHTS.location / 2));
      } else {
        const km = Math.min(...dists);
        if (km > LIMITS.distanceMaxKm) return null;
        const pts = Math.round(WEIGHTS.location * 0.6 * (1 - km / LIMITS.distanceMaxKm));
        score += pts;
        reasons.push(minus('distance', `${formatKm(km)} from preferred area`, WEIGHTS.location - pts));
      }
    }
  }

  // ---- BHK (15) ----
  if (l.bhk == null || (r.bhkMin == null && r.bhkMax == null)) {
    score += WEIGHTS.bhk;
  } else {
    const lo = r.bhkMin ?? r.bhkMax!;
    const hi = r.bhkMax ?? r.bhkMin!;
    if (l.bhk >= lo && l.bhk <= hi) {
      score += WEIGHTS.bhk;
      reasons.push(plus('bhk', `${bhkLabel(l.bhk)} as wanted`, WEIGHTS.bhk));
    } else {
      const diff = l.bhk < lo ? lo - l.bhk : l.bhk - hi;
      if (diff > LIMITS.bhkDiffMax) return null;
      const pts = Math.round(WEIGHTS.bhk * (diff <= 0.5 ? 0.6 : 0.35));
      score += pts;
      reasons.push(minus('bhk', `${bhkLabel(l.bhk)}, wanted ${lo === hi ? bhkLabel(lo) : `${bhkLabel(lo)} to ${bhkLabel(hi)}`}`, WEIGHTS.bhk - pts));
    }
  }

  // ---- carpet (10) ----
  if (l.carpetSqft == null || (r.carpetMinSqft == null && r.carpetMaxSqft == null)) {
    score += WEIGHTS.carpet;
  } else if (r.carpetMinSqft != null && l.carpetSqft < r.carpetMinSqft) {
    const short = r.carpetMinSqft - l.carpetSqft;
    const pct = short / r.carpetMinSqft;
    const pts = Math.max(0, Math.round(WEIGHTS.carpet * (1 - pct * 4)));
    score += pts;
    reasons.push(minus('carpet_small', `${Math.round(short)} sq ft smaller than wanted`, WEIGHTS.carpet - pts));
  } else {
    score += WEIGHTS.carpet;
    if (r.carpetMinSqft != null && l.carpetSqft >= r.carpetMinSqft * 1.1) {
      reasons.push(plus('carpet_large', `${Math.round(l.carpetSqft - r.carpetMinSqft)} sq ft more than the minimum`, WEIGHTS.carpet));
    }
  }

  // ---- property type (5): passed the hard filter ----
  score += WEIGHTS.type;

  // ---- furnishing (5) ----
  if (r.furnishing.length === 0 || l.furnishing == null) {
    score += WEIGHTS.furnishing;
  } else if (r.furnishing.includes(l.furnishing)) {
    score += WEIGHTS.furnishing;
    reasons.push(plus('furnishing', FURNISHING_LABEL[l.furnishing] ?? l.furnishing, WEIGHTS.furnishing));
  } else {
    score += 1;
    const wanted = r.furnishing.map((f) => (FURNISHING_LABEL[f] ?? f).toLowerCase()).join(' or ');
    reasons.push(minus('furnishing', `${FURNISHING_LABEL[l.furnishing] ?? l.furnishing}, wanted ${wanted}`, WEIGHTS.furnishing - 1));
  }

  // ---- parking (4) ----
  if (!r.parkingRequired) {
    score += WEIGHTS.parking;
  } else {
    const has = l.parkingCount ?? 0;
    if (has >= r.parkingRequired) {
      score += WEIGHTS.parking;
      reasons.push(plus('parking', has === 1 ? '1 parking' : `${has} parkings`, WEIGHTS.parking));
    } else {
      score += has > 0 ? 2 : 0;
      reasons.push(minus('parking', has === 0 ? 'No parking' : `${has} parking, wanted ${r.parkingRequired}`, has > 0 ? 2 : WEIGHTS.parking));
    }
  }

  // ---- availability (4): rentals compare available-from with move-in date ----
  if (rental && r.moveInBy && l.availableFrom) {
    const late = daysBetween(r.moveInBy, l.availableFrom);
    if (late <= 0) {
      score += WEIGHTS.availability;
      reasons.push(plus('available', 'Available by move-in date', WEIGHTS.availability));
    } else {
      const pts = late <= 15 ? 2 : 0;
      score += pts;
      reasons.push(minus('available_late', `Available ${late} days after move-in date`, WEIGHTS.availability - pts));
    }
  } else {
    score += WEIGHTS.availability;
  }

  // ---- pets (2) ----
  if (r.petsRequired) {
    if (l.petPolicy === 'allowed') {
      score += WEIGHTS.pets;
      reasons.push(plus('pets', 'Pets allowed', WEIGHTS.pets));
    } else if (l.petPolicy === 'not_allowed') {
      score -= 10;
      reasons.push(minus('pets', 'Pets not allowed', 10 + WEIGHTS.pets));
    } else {
      score += 1;
      reasons.push(minus('pets', 'Pets negotiable', 1));
    }
  } else {
    score += WEIGHTS.pets;
  }

  // ---- tenant profile (penalty only, neutral values from the fair-housing guard) ----
  if (rental && r.tenantProfile && r.tenantProfile !== 'any' && l.preferredTenants.length > 0) {
    if (!l.preferredTenants.includes(r.tenantProfile) && !l.preferredTenants.includes('any')) {
      score -= 8;
      reasons.push(minus('tenant_profile', 'Owner prefers a different tenant profile', 8));
    }
  }

  // ---- thin requirements: unknown criteria earn points silently, so cap the score and say why ----
  const hasBudget = (rental ? r.rentMaxPaise : r.budgetMaxPaise ?? r.budgetMinPaise) != null;
  const missing: string[] = [];
  if (!hasBudget) missing.push('budget');
  if (r.microMarketIds.length === 0) missing.push('area');
  if (r.bhkMin == null && r.bhkMax == null && r.carpetMinSqft == null) missing.push('size');
  if (missing.length > 0) {
    reasons.push(minus('thin_requirement', `No ${missing.join(', ')} in requirement yet`, 0));
    const cap = missing.length >= 2 ? 59 : 79;
    if (score > cap) score = cap;
  }

  const final = Math.max(0, Math.min(100, Math.round(score)));
  const band = bandFor(final);
  if (!band) return null;

  // Order: gaps first (what the agent must address), then strengths; each group by impact.
  reasons.sort((a, b) => (a.kind === b.kind ? Math.abs(b.delta) - Math.abs(a.delta) : a.kind === 'minus' ? -1 : 1));
  return { listingId: l.id, requirementId: r.id, score: final, band, reasons };
}

/** Scores many pairs; results sorted by score descending. */
export function rankMatches(
  pairs: Iterable<[ListingFacts, RequirementFacts]>,
  ctx: MatchContext,
): MatchResult[] {
  const out: MatchResult[] = [];
  for (const [l, r] of pairs) {
    const m = scoreMatch(l, r, ctx);
    if (m) out.push(m);
  }
  return out.sort((a, b) => b.score - a.score);
}
