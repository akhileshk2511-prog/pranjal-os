// Public search taxonomy: purposes, URL segments, curated facets, H1 formula and canonical paths.
// Pure and framework free so it can be unit tested and shared by search, sitemap and llms.txt.

export type Purpose = 'buy' | 'rent' | 'commercial' | 'new-projects';
export type CommercialMode = 'lease' | 'sale';
export type SortKey = 'newest' | 'price_asc' | 'price_desc' | 'most_reduced' | 'verified';

export type PropertyTypeEnum =
  | 'apartment' | 'villa' | 'row_house' | 'penthouse' | 'studio' | 'pg_coliving'
  | 'office' | 'shop' | 'showroom' | 'warehouse' | 'land' | 'building';

export interface TypeDef {
  slug: string;
  type: PropertyTypeEnum;
  /** Plural label used in H1s, e.g. "Flats". */
  label: string;
  /** Label when combined with BHK, e.g. "2 BHK Flats". */
  bhkLabel?: string;
  commercial: boolean;
}

export const TYPES: TypeDef[] = [
  { slug: 'flats', type: 'apartment', label: 'Flats', bhkLabel: 'Flats', commercial: false },
  { slug: 'apartments', type: 'apartment', label: 'Apartments', bhkLabel: 'Apartments', commercial: false },
  { slug: 'villas', type: 'villa', label: 'Villas', bhkLabel: 'Villas', commercial: false },
  { slug: 'penthouses', type: 'penthouse', label: 'Penthouses', bhkLabel: 'Penthouses', commercial: false },
  { slug: 'studios', type: 'studio', label: 'Studio Apartments', commercial: false },
  { slug: 'row-houses', type: 'row_house', label: 'Row Houses', bhkLabel: 'Row Houses', commercial: false },
  { slug: 'pg', type: 'pg_coliving', label: 'PG and Co-living', commercial: false },
  { slug: 'offices', type: 'office', label: 'Office Space', commercial: true },
  { slug: 'shops', type: 'shop', label: 'Shops', commercial: true },
  { slug: 'showrooms', type: 'showroom', label: 'Showrooms', commercial: true },
  { slug: 'warehouses', type: 'warehouse', label: 'Warehouses', commercial: true },
  { slug: 'plots', type: 'land', label: 'Plots', commercial: false },
];

export type FeatureSlug = 'furnished' | 'semi-furnished' | 'pet-friendly' | 'with-parking' | 'ready-to-move';
export const FEATURES: { slug: FeatureSlug; label: string; purposes: Purpose[] }[] = [
  { slug: 'furnished', label: 'Furnished', purposes: ['rent', 'buy', 'commercial'] },
  { slug: 'semi-furnished', label: 'Semi-furnished', purposes: ['rent', 'buy'] },
  { slug: 'pet-friendly', label: 'Pet-friendly', purposes: ['rent'] },
  { slug: 'with-parking', label: 'with Parking', purposes: ['rent', 'buy', 'commercial'] },
  { slug: 'ready-to-move', label: 'Ready to Move', purposes: ['buy', 'new-projects'] },
];

export interface BudgetBand {
  slug: string;
  label: string;
  /** Inclusive maximum in paise (monthly rent for rent, price otherwise). */
  maxPaise: number;
}
const L = 100_000 * 100; // 1 lakh in paise
const CR = 100 * L;
export const BUDGETS: Record<'rent' | 'buy', BudgetBand[]> = {
  rent: [
    { slug: 'under-50k', label: 'under ₹50K', maxPaise: 50_000 * 100 },
    { slug: 'under-75k', label: 'under ₹75K', maxPaise: 75_000 * 100 },
    { slug: 'under-1-lakh', label: 'under ₹1 Lakh', maxPaise: L },
    { slug: 'under-1-5-lakh', label: 'under ₹1.5 Lakh', maxPaise: 1.5 * L },
    { slug: 'under-2-lakh', label: 'under ₹2 Lakh', maxPaise: 2 * L },
  ],
  buy: [
    { slug: 'under-1-crore', label: 'under ₹1 Cr', maxPaise: CR },
    { slug: 'under-2-crore', label: 'under ₹2 Cr', maxPaise: 2 * CR },
    { slug: 'under-3-crore', label: 'under ₹3 Cr', maxPaise: 3 * CR },
    { slug: 'under-5-crore', label: 'under ₹5 Cr', maxPaise: 5 * CR },
  ],
};

export interface Locality {
  slug: string;
  name: string;
  /** Parent micro-market name (e.g. "Andheri West"), for H1s like "in Lokhandwala, Andheri West". */
  parentName: string | null;
  parentSlug: string | null;
}

/** Fully resolved search state. Path parts are SEO landing facets; the rest come from query params. */
export interface SearchState {
  purpose: Purpose;
  commercialMode: CommercialMode | null;
  locality: string | null;
  type: string | null; // type slug
  bhk: number | null;
  feature: FeatureSlug | null;
  budget: string | null; // budget slug
  // query-only filters (never indexable)
  minPricePaise: number | null;
  maxPricePaise: number | null;
  minCarpet: number | null;
  maxCarpet: number | null;
  furnishing: string | null;
  sort: SortKey;
  page: number;
  view: 'list' | 'map';
}

export const PAGE_SIZE = 12;
export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'newest', label: 'Newest' },
  { key: 'price_asc', label: 'Price: low to high' },
  { key: 'price_desc', label: 'Price: high to low' },
  { key: 'most_reduced', label: 'Most reduced' },
  { key: 'verified', label: 'Verified first' },
];

export function emptyState(purpose: Purpose): SearchState {
  return {
    purpose, commercialMode: null, locality: null, type: null, bhk: null, feature: null, budget: null,
    minPricePaise: null, maxPricePaise: null, minCarpet: null, maxCarpet: null, furnishing: null,
    sort: 'newest', page: 1, view: 'list',
  };
}

export type ParseResult =
  | { ok: true; state: SearchState; canonicalPath: string; redirect: false }
  | { ok: true; state: SearchState; canonicalPath: string; redirect: true }
  | { ok: false };

const BHK_TYPE = /^(\d)-bhk-([a-z-]+)$/;

/**
 * Parses path segments after the purpose, e.g. rent + ['lokhandwala', '2-bhk-flats'].
 * Commercial takes an optional leading 'lease' or 'sale'. Returns redirect=true when the
 * segments are valid but not in canonical order or form.
 */
export function parseSegments(purpose: Purpose, segments: string[], localities: Map<string, Locality>): ParseResult {
  const state = emptyState(purpose);
  const segs = segments.map((s) => decodeURIComponent(s).toLowerCase());
  let i = 0;
  if (purpose === 'commercial' && (segs[0] === 'lease' || segs[0] === 'sale')) {
    state.commercialMode = segs[0];
    i = 1;
  }
  const rest = segs.slice(i);
  if (rest.length > 3) return { ok: false };
  if (purpose === 'new-projects' && rest.length > 1) return { ok: false };

  for (const s of rest) {
    if (localities.has(s) && !state.locality) { state.locality = s; continue; }
    const t = TYPES.find((x) => x.slug === s);
    if (t && !state.type && !state.bhk) { state.type = t.slug; continue; }
    const m = BHK_TYPE.exec(s);
    if (m && !state.type) {
      const tt = TYPES.find((x) => x.slug === m[2]);
      if (!tt || !tt.bhkLabel) return { ok: false };
      state.bhk = Number(m[1]);
      state.type = tt.slug;
      continue;
    }
    const f = FEATURES.find((x) => x.slug === s);
    if (f && !state.feature && !state.budget && f.purposes.includes(purpose)) { state.feature = f.slug; continue; }
    const bp = budgetPurpose(purpose);
    const b = bp ? BUDGETS[bp].find((x) => x.slug === s) : undefined;
    if (b && !state.budget && !state.feature) { state.budget = b.slug; continue; }
    return { ok: false };
  }
  // Type must fit the purpose: commercial types only under /commercial, residential ones elsewhere.
  if (state.type) {
    const t = TYPES.find((x) => x.slug === state.type)!;
    if (purpose === 'commercial' ? !t.commercial : t.commercial) return { ok: false };
  }
  // Feature and budget need a locality (curated combos only).
  if ((state.feature || state.budget) && !state.locality) return { ok: false };

  const canonicalPath = pathFor(state);
  const actual = '/' + [purpose, ...segs].join('/');
  return { ok: true, state, canonicalPath, redirect: actual !== canonicalPath };
}

export function budgetPurpose(p: Purpose): 'rent' | 'buy' | null {
  return p === 'rent' ? 'rent' : p === 'buy' ? 'buy' : null;
}

/** Canonical path for the path facets of a state (query filters are never part of it). */
export function pathFor(s: Pick<SearchState, 'purpose' | 'commercialMode' | 'locality' | 'type' | 'bhk' | 'feature' | 'budget'>): string {
  const parts: string[] = [s.purpose];
  if (s.purpose === 'commercial' && s.commercialMode) parts.push(s.commercialMode);
  if (s.locality) parts.push(s.locality);
  if (s.type) parts.push(s.bhk ? `${s.bhk}-bhk-${s.type}` : s.type);
  if (s.feature) parts.push(s.feature);
  else if (s.budget) parts.push(s.budget);
  return '/' + parts.join('/');
}

function purposePhrase(s: SearchState): string {
  if (s.purpose === 'rent') return 'for Rent';
  if (s.purpose === 'buy') return 'for Sale';
  if (s.purpose === 'new-projects') return 'in New Projects';
  if (s.commercialMode === 'lease') return 'for Lease';
  if (s.commercialMode === 'sale') return 'for Sale';
  return 'for Lease and Sale';
}

function placePhrase(s: SearchState, localities: Map<string, Locality>): string {
  if (!s.locality) return 'in Andheri West';
  const l = localities.get(s.locality);
  if (!l) return '';
  if (s.purpose === 'commercial' && /road$/i.test(l.name)) return `on ${l.name}`;
  return l.parentName ? `in ${l.name}, ${l.parentName}` : `in ${l.name}`;
}

/** H1 formula from sitemap.md 1.2, e.g. "2 BHK Flats for Rent in Lokhandwala, Andheri West". */
export function headingFor(s: SearchState, localities: Map<string, Locality>): string {
  const t = s.type ? TYPES.find((x) => x.slug === s.type) : undefined;
  let subject: string;
  if (s.purpose === 'new-projects') subject = s.bhk ? `${s.bhk} BHK Homes` : 'New Project Homes';
  else if (t) subject = s.bhk ? `${s.bhk} BHK ${t.bhkLabel ?? t.label}` : t.label;
  else if (s.purpose === 'commercial') subject = 'Commercial Property';
  else subject = s.bhk ? `${s.bhk} BHK Flats` : 'Flats';

  const feature = s.feature ? FEATURES.find((f) => f.slug === s.feature) : undefined;
  if (feature) {
    subject = feature.slug === 'with-parking' ? `${subject} with Parking` : `${feature.label} ${subject}`;
  }
  const bp = budgetPurpose(s.purpose);
  const budget = s.budget && bp ? BUDGETS[bp].find((b) => b.slug === s.budget) : undefined;
  const purpose = s.purpose === 'new-projects' ? '' : ` ${purposePhrase(s)}`;
  const place = placePhrase(s, localities);
  return `${subject}${purpose} ${place}${budget ? ` ${budget.label}` : ''}`.replace(/\s+/g, ' ').trim();
}

const INT = /^\d+$/;
function int(v: string | undefined, max = Number.MAX_SAFE_INTEGER): number | null {
  if (!v || !INT.test(v)) return null;
  const n = Number(v);
  return n > 0 && n <= max ? n : null;
}

export type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** Applies query-string filters (budget in rupees, carpet in sq ft) on top of a path state. */
export function applySearchParams(base: SearchState, sp: RawSearchParams): SearchState {
  const s = { ...base };
  const minR = int(first(sp.min));
  const maxR = int(first(sp.max));
  s.minPricePaise = minR ? minR * 100 : null;
  s.maxPricePaise = maxR ? maxR * 100 : null;
  s.minCarpet = int(first(sp.carpet_min), 100_000);
  s.maxCarpet = int(first(sp.carpet_max), 100_000);
  const bhk = int(first(sp.bhk), 9);
  if (bhk && !s.bhk && !s.type) s.bhk = bhk;
  const furn = first(sp.furnishing);
  s.furnishing = furn && ['unfurnished', 'semi_furnished', 'fully_furnished', 'bare_shell', 'warm_shell', 'plug_and_play'].includes(furn) ? furn : null;
  const sort = first(sp.sort);
  s.sort = SORTS.some((x) => x.key === sort) ? (sort as SortKey) : 'newest';
  s.page = int(first(sp.page), 500) ?? 1;
  s.view = first(sp.view) === 'map' ? 'map' : 'list';
  return s;
}

/** True when any non-path filter is set, so the page must be noindex with canonical to the path. */
export function hasQueryFilters(s: SearchState): boolean {
  return Boolean((s.bhk && !s.type) || s.minPricePaise || s.maxPricePaise || s.minCarpet || s.maxCarpet || s.furnishing || s.sort !== 'newest' || s.view === 'map');
}

/** Query string for a state (only non-default query filters), used by pagination and sorting links. */
export function queryFor(s: SearchState, override: Partial<SearchState> = {}): string {
  const m = { ...s, ...override };
  const q = new URLSearchParams();
  if (m.minPricePaise) q.set('min', String(Math.round(m.minPricePaise / 100)));
  if (m.maxPricePaise) q.set('max', String(Math.round(m.maxPricePaise / 100)));
  if (m.minCarpet) q.set('carpet_min', String(m.minCarpet));
  if (m.maxCarpet) q.set('carpet_max', String(m.maxCarpet));
  if (m.bhk && !m.type) q.set('bhk', String(m.bhk));
  if (m.furnishing) q.set('furnishing', m.furnishing);
  if (m.sort !== 'newest') q.set('sort', m.sort);
  if (m.page > 1) q.set('page', String(m.page));
  if (m.view === 'map') q.set('view', 'map');
  const str = q.toString();
  return str ? `?${str}` : '';
}

/** Indexable only for curated path combos with enough results and no query filters (page N keeps its own canonical). */
export function robotsFor(s: SearchState, total: number): { index: boolean; follow: boolean } {
  if (hasQueryFilters(s)) return { index: false, follow: true };
  if (total < 3) return { index: false, follow: true };
  return { index: true, follow: true };
}
