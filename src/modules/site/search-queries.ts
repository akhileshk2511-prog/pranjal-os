// Public listing reads for the website. Published, public-status listings only, tenant-scoped by RLS
// (withOrg on the site org). Every function is a 'use cache' entry tagged so PMS edits expire it at once.
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { sql, type SQL } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { tags } from '@/lib/cache/tags';
import { publicMediaUrl } from '@/integrations/storage';
import { siteOrgId } from './org';
import { BUDGETS, budgetPurpose, PAGE_SIZE, TYPES, type Locality, type Purpose, type SearchState } from './taxonomy';
import type { CardImage, CardListing, LocalityCount, SearchResult } from './types';
import { listingPath } from './urls';

export const PUBLIC_STATUSES = ['available', 'on_hold', 'under_offer'] as const;

type SearchTagPurpose = 'buy' | 'rent' | 'commercial' | 'projects';
export const searchTagPurpose = (p: Purpose): SearchTagPurpose => (p === 'new-projects' ? 'projects' : p);

/** Tags every public listing read carries, so any publish or edit in the PMS expires it. */
export function tagAllListingReads(): void {
  cacheTag(tags.listingsSearch('buy'), tags.listingsSearch('rent'), tags.listingsSearch('commercial'), tags.listingsSearch('projects'));
}

const baseWhere = sql`l.is_published and l.deleted_at is null and l.status in ('available','on_hold','under_offer')`;

function purposeWhere(p: Purpose, mode: SearchState['commercialMode']): SQL {
  switch (p) {
    case 'rent':
      return sql`l.segment = 'residential' and l.listing_type in ('rent','lease')`;
    case 'buy':
      return sql`l.segment = 'residential' and l.listing_type in ('resale','redevelopment','pre_leased')`;
    case 'new-projects':
      return sql`l.listing_type = 'new_project'`;
    case 'commercial':
      if (mode === 'lease') return sql`l.segment = 'commercial' and l.listing_type in ('lease','rent')`;
      if (mode === 'sale') return sql`l.segment = 'commercial' and l.listing_type in ('resale','pre_leased','new_project','redevelopment')`;
      return sql`l.segment = 'commercial'`;
  }
}

/** Monthly rent for rentals, else price. */
const priceCol = sql`(case when l.listing_type in ('rent','lease') then l.rent_paise_monthly else l.price_paise end)`;

function filterWhere(s: SearchState, opts: { skipBhk?: boolean; skipLocality?: boolean } = {}): SQL {
  const parts: SQL[] = [baseWhere, purposeWhere(s.purpose, s.commercialMode)];
  if (s.locality && !opts.skipLocality) {
    parts.push(sql`(mm.slug = ${s.locality} or pm.slug = ${s.locality})`);
  }
  if (s.type) {
    const t = TYPES.find((x) => x.slug === s.type);
    if (t) parts.push(sql`l.property_type = ${t.type}`);
  }
  if (s.bhk && !opts.skipBhk) parts.push(sql`floor(l.bhk) = ${s.bhk}`);
  switch (s.feature) {
    case 'furnished': parts.push(sql`l.furnishing = 'fully_furnished'`); break;
    case 'semi-furnished': parts.push(sql`l.furnishing = 'semi_furnished'`); break;
    case 'pet-friendly': parts.push(sql`l.pet_policy = 'allowed'`); break;
    case 'with-parking': parts.push(sql`coalesce(l.parking_count, 0) > 0`); break;
    case 'ready-to-move': parts.push(sql`(l.available_from is null or l.available_from <= current_date)`); break;
    default: break;
  }
  const bp = budgetPurpose(s.purpose);
  const band = s.budget && bp ? BUDGETS[bp].find((b) => b.slug === s.budget) : undefined;
  if (band) parts.push(sql`${priceCol} <= ${band.maxPaise}`);
  if (s.minPricePaise) parts.push(sql`${priceCol} >= ${s.minPricePaise}`);
  if (s.maxPricePaise) parts.push(sql`${priceCol} <= ${s.maxPricePaise}`);
  if (s.minCarpet) parts.push(sql`l.carpet_sqft >= ${s.minCarpet}`);
  if (s.maxCarpet) parts.push(sql`l.carpet_sqft <= ${s.maxCarpet}`);
  if (s.furnishing) parts.push(sql`l.furnishing = ${s.furnishing}`);
  return sql.join(parts, sql` and `);
}

function orderBy(s: SearchState): SQL {
  switch (s.sort) {
    case 'price_asc': return sql`${priceCol} asc nulls last, l.id`;
    case 'price_desc': return sql`${priceCol} desc nulls last, l.id`;
    case 'most_reduced': return sql`(l.previous_price_paise - l.price_paise) desc nulls last, l.published_at desc nulls last, l.id`;
    case 'verified': return sql`l.verified_at desc nulls last, l.published_at desc nulls last, l.id`;
    default: return sql`l.featured desc, l.published_at desc nulls last, l.id desc`;
  }
}

const cardSelect = sql`
  l.id, l.code, l.slug, coalesce(nullif(l.headline, ''), l.title) as title, l.listing_type, l.segment, l.property_type, l.status,
  l.bhk::float8 as bhk, l.carpet_sqft::float8 as carpet_sqft, l.price_paise, l.rent_paise_monthly, l.deposit_paise,
  l.price_per_sqft_paise, l.display_price_rule, l.price_qualifier, l.furnishing, l.lat::float8 as lat, l.lng::float8 as lng,
  l.previous_price_paise, l.verified_at, l.exclusive, l.featured, l.published_at, l.video_url, l.tour_url,
  mm.name as locality_name, mm.slug as locality_slug, b.name as building_name,
  img.bucket as img_bucket, img.storage_key as img_key, img.variants as img_variants, img.blur_data_url as img_blur,
  img.width as img_w, img.height as img_h, img.alt as img_alt, img.is_actual as img_actual,
  (select count(*)::int from listing_media x where x.listing_id = l.id and x.deleted_at is null and x.is_public and x.role = 'photo') as photo_count,
  exists(select 1 from listing_media x where x.listing_id = l.id and x.deleted_at is null and x.is_public and x.role = 'floor_plan') as has_floor_plan`;

const cardFrom = sql`
  from listings l
  join micro_markets mm on mm.id = l.micro_market_id
  left join micro_markets pm on pm.id = mm.parent_id
  left join buildings b on b.id = l.building_id
  left join lateral (
    select m.bucket, m.storage_key, m.variants, m.blur_data_url, m.width, m.height,
           coalesce(lm.alt, m.alt) as alt, lm.is_actual_photo as is_actual
    from listing_media lm join media m on m.id = lm.media_id
    where lm.listing_id = l.id and lm.deleted_at is null and lm.is_public and lm.role = 'photo'
    order by lm.is_cover desc, lm.position asc
    limit 1
  ) img on true`;

type Variants = Record<string, { key: string; width: number; format: string }> | null;

/** Public image URL. Seed placeholders are static files in /public; uploads use the best webp variant. */
export function imageUrl(bucket: string, key: string, variants: Variants, target = 960): string {
  if (bucket === 'seed') return '/' + key.split('#')[0];
  if (variants) {
    const webp = Object.values(variants).filter((v) => v.format === 'webp').sort((a, b) => a.width - b.width);
    const pick = webp.find((v) => v.width >= target) ?? webp[webp.length - 1];
    if (pick) return publicMediaUrl(pick.key);
  }
  return publicMediaUrl(key);
}

type Row = Record<string, unknown>;
const NEW_DAYS = 14;

function toCard(r: Row): CardListing {
  const published = r.published_at ? new Date(r.published_at as string) : null;
  const price = r.price_paise as number | null;
  const prev = r.previous_price_paise as number | null;
  const listingType = r.listing_type as string;
  const localitySlug = r.locality_slug as string;
  const title = r.title as string;
  return {
    id: r.id as string,
    code: r.code as string,
    href: listingPath({ propertyType: r.property_type as string, localitySlug, slug: r.slug as string }),
    title,
    listingType,
    segment: r.segment as CardListing['segment'],
    propertyType: r.property_type as string,
    status: r.status as string,
    bhk: (r.bhk as number | null) ?? null,
    carpetSqft: (r.carpet_sqft as number | null) ?? null,
    pricePaise: price === null ? null : Number(price),
    rentPaiseMonthly: r.rent_paise_monthly === null ? null : Number(r.rent_paise_monthly),
    depositPaise: r.deposit_paise === null ? null : Number(r.deposit_paise),
    pricePerSqftPaise: r.price_per_sqft_paise === null ? null : Number(r.price_per_sqft_paise),
    displayPriceRule: r.display_price_rule as CardListing['displayPriceRule'],
    priceQualifier: r.price_qualifier as string,
    furnishing: (r.furnishing as string | null) ?? null,
    localityName: r.locality_name as string,
    localitySlug,
    buildingName: (r.building_name as string | null) ?? null,
    lat: (r.lat as number | null) ?? null,
    lng: (r.lng as number | null) ?? null,
    image: r.img_key
      ? {
          src: imageUrl(r.img_bucket as string, r.img_key as string, r.img_variants as Variants),
          blur: (r.img_blur as string | null) ?? null,
          width: (r.img_w as number | null) ?? 1600,
          height: (r.img_h as number | null) ?? 1067,
          alt: (r.img_alt as string | null) ?? `${title}, photo`,
          isActualPhoto: r.img_actual !== false,
        }
      : null,
    photoCount: (r.photo_count as number) ?? 0,
    hasVideo: Boolean(r.video_url || r.tour_url),
    hasFloorPlan: Boolean(r.has_floor_plan),
    isNew: published ? Date.now() - published.getTime() < NEW_DAYS * 86_400_000 : false,
    priceReducedPaise: price !== null && prev !== null && Number(prev) > Number(price) ? Number(prev) - Number(price) : null,
    verified: Boolean(r.verified_at),
    exclusive: Boolean(r.exclusive),
    featured: Boolean(r.featured),
    publishedAt: published ? published.toISOString() : null,
  };
}

/** Search with counts and facets. Pagination is PAGE_SIZE per page; "Load more" requests page N+1. */
export async function searchListings(state: SearchState): Promise<SearchResult> {
  'use cache';
  cacheLife('hours');
  cacheTag(tags.listingsSearch(searchTagPurpose(state.purpose)));
  if (state.locality) cacheTag(tags.locality(state.locality));
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const where = filterWhere(state);
    const offset = (state.page - 1) * PAGE_SIZE;
    const [items, total, bhk, loc] = await Promise.all([
      tx.execute(sql`select ${cardSelect} ${cardFrom} where ${where} order by ${orderBy(state)} limit ${PAGE_SIZE} offset ${offset}`),
      tx.execute(sql`select count(*)::int as n ${cardFrom} where ${where}`),
      tx.execute(sql`select floor(l.bhk)::int as bhk, count(*)::int as n ${cardFrom} where ${filterWhere(state, { skipBhk: true })} and l.bhk >= 1 group by 1 order by 1`),
      tx.execute(sql`select mm.slug, mm.name, count(*)::int as n ${cardFrom} where ${filterWhere(state, { skipLocality: true })} group by 1, 2 order by 3 desc, 2`),
    ]);
    return {
      total: (total[0] as Row | undefined)?.n as number ?? 0,
      items: (items as unknown as Row[]).map(toCard),
      bhkCounts: (bhk as unknown as Row[]).map((r) => ({ bhk: r.bhk as number, count: r.n as number })),
      localityCounts: (loc as unknown as Row[]).map((r) => ({ slug: r.slug as string, name: r.name as string, count: r.n as number })),
    };
  });
}

/** Map pins for a search (all matches, capped), loaded only when the user opens the map. */
export async function searchPins(state: SearchState): Promise<CardListing[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(tags.listingsSearch(searchTagPurpose(state.purpose)));
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx.execute(sql`select ${cardSelect} ${cardFrom} where ${filterWhere(state)} and l.lat is not null order by ${orderBy(state)} limit 500`);
    return (rows as unknown as Row[]).map(toCard);
  });
}

async function cards(where: SQL, order: SQL, limit: number): Promise<CardListing[]> {
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx.execute(sql`select ${cardSelect} ${cardFrom} where ${baseWhere} and ${where} order by ${order} limit ${limit}`);
    return (rows as unknown as Row[]).map(toCard);
  });
}

export async function featuredListings(limit = 6): Promise<CardListing[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('site:home');
  tagAllListingReads();
  return cards(sql`l.listing_type <> 'new_project'`, sql`l.featured desc, l.verified_at desc nulls last, l.published_at desc nulls last`, limit);
}

export async function latestRentals(limit = 8): Promise<CardListing[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('site:home', tags.listingsSearch('rent'));
  return cards(sql`l.segment = 'residential' and l.listing_type in ('rent','lease')`, sql`l.published_at desc nulls last, l.id desc`, limit);
}

export async function newProjectListings(limit = 4): Promise<CardListing[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('site:home', tags.listingsSearch('projects'));
  return cards(sql`l.listing_type = 'new_project'`, sql`l.featured desc, l.published_at desc nulls last`, limit);
}

/** Similar listings for detail pages (S2): same purpose group and locality first, then nearby. */
export async function similarListings(listingId: string, limit = 6): Promise<CardListing[]> {
  'use cache';
  cacheLife('hours');
  tagAllListingReads();
  cacheTag(tags.listing(listingId));
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx.execute(sql`
      with me as (select listing_type, segment, micro_market_id, bhk, coalesce(rent_paise_monthly, price_paise) as p from listings where id = ${listingId})
      select ${cardSelect} ${cardFrom}, me
      where ${baseWhere} and l.id <> ${listingId} and l.segment = me.segment
        and (case when me.listing_type in ('rent','lease') then l.listing_type in ('rent','lease') else l.listing_type not in ('rent','lease') end)
      order by (l.micro_market_id = me.micro_market_id) desc, abs(coalesce(l.bhk, 0) - coalesce(me.bhk, 0)) asc,
               abs(coalesce(l.rent_paise_monthly, l.price_paise, 0) - coalesce(me.p, 0)) asc
      limit ${limit}`);
    return (rows as unknown as Row[]).map(toCard);
  });
}

/** Published micro-markets with their parent, for parsing, autocomplete and H1s. */
export async function publicLocalities(): Promise<Locality[]> {
  'use cache';
  cacheLife('days');
  cacheTag('areas');
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx.execute(sql`
      select mm.slug, mm.name, pm.name as parent_name, pm.slug as parent_slug
      from micro_markets mm left join micro_markets pm on pm.id = mm.parent_id
      where mm.deleted_at is null and mm.is_published order by mm.position, mm.name`);
    return (rows as unknown as Row[]).map((r) => ({
      slug: r.slug as string, name: r.name as string,
      parentName: (r.parent_name as string | null) ?? null, parentSlug: (r.parent_slug as string | null) ?? null,
    }));
  });
}

/** Live counts per micro-market for one purpose (home "browse by area", link blocks). */
export async function localityCounts(purpose: Purpose): Promise<LocalityCount[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(tags.listingsSearch(searchTagPurpose(purpose)));
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx.execute(sql`
      select mm.slug, mm.name, count(*)::int as n ${cardFrom}
      where ${baseWhere} and ${purposeWhere(purpose, null)}
      group by 1, 2 order by 3 desc, 2`);
    return (rows as unknown as Row[]).map((r) => ({ slug: r.slug as string, name: r.name as string, count: r.n as number }));
  });
}

/** Counts across all purposes per micro-market, for the home page area grid. */
export async function allLocalityCounts(): Promise<{ slug: string; name: string; rent: number; buy: number; commercial: number }[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('site:home');
  tagAllListingReads();
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx.execute(sql`
      select mm.slug, mm.name,
        count(*) filter (where l.segment = 'residential' and l.listing_type in ('rent','lease'))::int as rent,
        count(*) filter (where l.segment = 'residential' and l.listing_type in ('resale','redevelopment','pre_leased'))::int as buy,
        count(*) filter (where l.segment = 'commercial')::int as commercial
      from listings l join micro_markets mm on mm.id = l.micro_market_id
      where ${baseWhere}
      group by 1, 2 order by count(*) desc, 2`);
    return (rows as unknown as Row[]).map((r) => ({
      slug: r.slug as string, name: r.name as string, rent: r.rent as number, buy: r.buy as number, commercial: r.commercial as number,
    }));
  });
}

/** One cover photo per micro-market (its best listing's cover), for the home page area tiles. */
export async function localityCovers(): Promise<Record<string, CardImage>> {
  'use cache';
  cacheLife('hours');
  cacheTag('site:home');
  tagAllListingReads();
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx.execute(sql`
      select distinct on (mm.slug) ${cardSelect} ${cardFrom}
      where ${baseWhere} and img.storage_key is not null
      order by mm.slug, l.featured desc, l.verified_at desc nulls last, l.published_at desc nulls last`);
    const out: Record<string, CardImage> = {};
    for (const c of (rows as unknown as Row[]).map(toCard)) if (c.image) out[c.localitySlug] = c.image;
    return out;
  });
}

/** Every public listing URL with lastmod, for sitemaps and llms.txt. */
export async function publicListingUrls(): Promise<{ href: string; code: string; updatedAt: string }[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(tags.sitemap('listings'));
  tagAllListingReads();
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx.execute(sql`
      select l.code, l.slug, l.property_type, mm.slug as locality_slug, l.updated_at
      from listings l join micro_markets mm on mm.id = l.micro_market_id
      where ${baseWhere} order by l.published_at desc nulls last`);
    return (rows as unknown as Row[]).map((r) => ({
      code: r.code as string,
      href: listingPath({ propertyType: r.property_type as string, localitySlug: r.locality_slug as string, slug: r.slug as string }),
      updatedAt: new Date(r.updated_at as string).toISOString(),
    }));
  });
}

/** One public listing card by short code (OG images, share previews). */
export async function listingCardByCode(code: string): Promise<CardListing | null> {
  'use cache';
  cacheLife('hours');
  tagAllListingReads();
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx.execute(sql`select ${cardSelect} ${cardFrom} where ${baseWhere} and l.code = ${code.toUpperCase()} limit 1`);
    const r = (rows as unknown as Row[])[0];
    if (r) cacheTag(tags.listing(r.id as string));
    return r ? toCard(r) : null;
  });
}

/** Count for any path state (used by the sitemap to apply the "3 or more results" index rule). */
export async function countFor(state: SearchState): Promise<number> {
  'use cache';
  cacheLife('hours');
  cacheTag(tags.listingsSearch(searchTagPurpose(state.purpose)));
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const r = await tx.execute(sql`select count(*)::int as n ${cardFrom} where ${filterWhere(state)}`);
    return ((r[0] as Row | undefined)?.n as number) ?? 0;
  });
}
