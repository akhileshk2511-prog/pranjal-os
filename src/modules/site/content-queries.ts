// Public content reads: area guides, buildings and projects. Counts and cards reuse S1's search queries so
// numbers on area pages always equal the numbers on the search pages.
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { computeBands, type Band } from '@/lib/calculators/bands';
import { tags } from '@/lib/cache/tags';
import { getSiteOrg, siteOrgId } from './org';
import { countFor, listingCardByCode, searchListings, tagAllListingReads } from './search-queries';
import { emptyState } from './taxonomy';
import type { CardListing } from './types';

type Row = Record<string, unknown>;

export interface GuideSection {
  key: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  /** Shown as a small "to verify" note when the content still needs a fact check. */
  toVerify?: boolean;
}

export interface AreaSummary {
  slug: string;
  name: string;
  parentName: string | null;
  intro: string | null;
  hasGuide: boolean;
  rentCount: number;
  buyCount: number;
}

export interface AreaGuide {
  slug: string;
  name: string;
  parentName: string | null;
  parentSlug: string | null;
  lat: number | null;
  lng: number | null;
  title: string;
  intro: string | null;
  sections: GuideSection[];
  faqs: { q: string; a: string }[];
  lastReviewedAt: string | null;
  /** CMS search fields (M12); empty when not set. */
  seo: { title?: string; description?: string };
  counts: { rent: number; buy: number; commercial: number };
  subAreas: { slug: string; name: string; count: number }[];
  neighbours: { slug: string; name: string; km: number }[];
  rentBands: Band[];
  saleBands: Band[];
  buildings: { slug: string; name: string; listings: number }[];
  rentals: CardListing[];
  sales: CardListing[];
  computedAt: string;
}

const PUBLIC = sql`l.is_published and l.deleted_at is null and l.status in ('available','on_hold','under_offer')`;

function toBandInput(rows: Row[]) {
  // Postgres returns bigint/numeric as strings: coerce, or the median would concatenate them.
  const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
  return rows.map((r) => ({ bhk: num(r.bhk), amountPaise: num(r.amount), carpetSqft: num(r.carpet) }));
}

/** All published micro-markets with guide availability and live counts. */
export async function areaIndex(): Promise<AreaSummary[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('areas', tags.sitemap('areas'));
  tagAllListingReads();
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select mm.slug, mm.name, pm.name as parent_name, g.intro, (g.id is not null) as has_guide,
        (select count(*)::int from listings l join micro_markets lm on lm.id = l.micro_market_id
          where ${PUBLIC} and (lm.id = mm.id or lm.parent_id = mm.id) and l.segment = 'residential' and l.listing_type in ('rent','lease')) as rent_n,
        (select count(*)::int from listings l join micro_markets lm on lm.id = l.micro_market_id
          where ${PUBLIC} and (lm.id = mm.id or lm.parent_id = mm.id) and l.segment = 'residential' and l.listing_type in ('resale','redevelopment','pre_leased')) as buy_n
      from micro_markets mm
      left join micro_markets pm on pm.id = mm.parent_id
      left join area_guides g on g.micro_market_id = mm.id and g.locale = 'en' and g.status = 'published' and g.deleted_at is null
      where mm.deleted_at is null and mm.is_published
      order by (g.id is null), mm.position, mm.name`)) as unknown as Row[];
    return rows.map((r) => ({
      slug: r.slug as string,
      name: r.name as string,
      parentName: (r.parent_name as string | null) ?? null,
      intro: (r.intro as string | null) ?? null,
      hasGuide: Boolean(r.has_guide),
      rentCount: r.rent_n as number,
      buyCount: r.buy_n as number,
    }));
  });
}

/** Slugs for generateStaticParams. */
export async function areaSlugs(): Promise<string[]> {
  return (await areaIndex()).map((a) => a.slug);
}

export async function areaGuide(slug: string): Promise<AreaGuide | null> {
  'use cache';
  cacheLife('hours');
  cacheTag(`area:${slug}`, tags.locality(slug), 'areas');
  tagAllListingReads();
  const orgId = await siteOrgId();
  const base = await withOrg({ orgId }, async (tx) => {
    const [mm] = (await tx.execute(sql`
      select mm.id, mm.parent_id, mm.slug, mm.name, mm.lat::float8 as lat, mm.lng::float8 as lng, pm.name as parent_name, pm.slug as parent_slug,
        g.title, g.intro, g.sections, g.faqs, g.last_reviewed_at, g.seo
      from micro_markets mm
      left join micro_markets pm on pm.id = mm.parent_id
      left join area_guides g on g.micro_market_id = mm.id and g.locale = 'en' and g.status = 'published' and g.deleted_at is null
      where mm.slug = ${slug} and mm.deleted_at is null and mm.is_published limit 1`)) as unknown as Row[];
    if (!mm) return null;
    const id = mm.id as string;
    const inArea = sql`(lm.id = ${id} or lm.parent_id = ${id})`;
    const [subs, rent, sale, bld, nb] = await Promise.all([
      tx.execute(sql`
        select c.slug, c.name, (select count(*)::int from listings l where ${PUBLIC} and l.micro_market_id = c.id) as n
        from micro_markets c where c.parent_id = ${id} and c.deleted_at is null and c.is_published order by c.position, c.name`),
      tx.execute(sql`
        select l.bhk::float8 as bhk, l.rent_paise_monthly as amount, l.carpet_sqft::float8 as carpet
        from listings l join micro_markets lm on lm.id = l.micro_market_id
        where ${PUBLIC} and ${inArea} and l.segment = 'residential' and l.listing_type in ('rent','lease')`),
      tx.execute(sql`
        select l.bhk::float8 as bhk, l.price_paise as amount, l.carpet_sqft::float8 as carpet
        from listings l join micro_markets lm on lm.id = l.micro_market_id
        where ${PUBLIC} and ${inArea} and l.segment = 'residential' and l.listing_type in ('resale','redevelopment','pre_leased')`),
      tx.execute(sql`
        select b.slug, b.name, count(l.id)::int as n
        from buildings b join micro_markets lm on lm.id = b.micro_market_id
        left join listings l on l.building_id = b.id and ${PUBLIC}
        where ${inArea} and b.deleted_at is null and b.is_published
        group by b.slug, b.name order by n desc, b.name limit 12`),
      mm.lat != null
        ? tx.execute(sql`
          select o.slug, o.name,
            round((6371 * acos(least(1, cos(radians(${mm.lat as number})) * cos(radians(o.lat::float8)) * cos(radians(o.lng::float8) - radians(${mm.lng as number}))
              + sin(radians(${mm.lat as number})) * sin(radians(o.lat::float8)))))::numeric, 1)::float8 as km
          from micro_markets o
          where o.id <> ${id} and o.deleted_at is null and o.is_published and o.lat is not null
            and o.id is distinct from ${(mm.parent_id as string | null) ?? null}::uuid
            and o.parent_id is distinct from ${id}
          order by km asc limit 5`)
        : Promise.resolve([] as unknown[]),
    ]);
    return {
      mm,
      subs: (subs as unknown as Row[]).map((r) => ({ slug: r.slug as string, name: r.name as string, count: r.n as number })),
      rentBands: computeBands(toBandInput(rent as unknown as Row[])),
      saleBands: computeBands(toBandInput(sale as unknown as Row[])),
      buildings: (bld as unknown as Row[]).map((r) => ({ slug: r.slug as string, name: r.name as string, listings: r.n as number })),
      neighbours: (nb as unknown as Row[]).map((r) => ({ slug: r.slug as string, name: r.name as string, km: r.km as number })),
    };
  });
  if (!base) return null;
  const { mm } = base;

  // Counts and cards come from the same functions the search pages use.
  const rentState = { ...emptyState('rent' as const), locality: slug };
  const buyState = { ...emptyState('buy' as const), locality: slug };
  const commState = { ...emptyState('commercial' as const), locality: slug };
  const [rentRes, buyRes, commN] = await Promise.all([searchListings(rentState), searchListings(buyState), countFor(commState)]);

  const name = mm.name as string;
  const parentName = (mm.parent_name as string | null) ?? null;
  return {
    slug,
    name,
    parentName,
    parentSlug: (mm.parent_slug as string | null) ?? null,
    lat: (mm.lat as number | null) ?? null,
    lng: (mm.lng as number | null) ?? null,
    title: (mm.title as string | null) ?? `${name}${parentName ? `, ${parentName}` : ''}: area guide`,
    intro: (mm.intro as string | null) ?? null,
    sections: ((mm.sections as GuideSection[] | null) ?? []).map((s) => ({ ...s, paragraphs: s.paragraphs ?? [] })),
    faqs: (mm.faqs as { q: string; a: string }[] | null) ?? [],
    lastReviewedAt: mm.last_reviewed_at ? new Date(mm.last_reviewed_at as string).toISOString() : null,
    seo: (mm.seo as AreaGuide['seo'] | null) ?? {},
    counts: { rent: rentRes.total, buy: buyRes.total, commercial: commN },
    subAreas: base.subs,
    neighbours: base.neighbours,
    rentBands: base.rentBands,
    saleBands: base.saleBands,
    buildings: base.buildings,
    rentals: rentRes.items.slice(0, 6),
    sales: buyRes.items.slice(0, 6),
    computedAt: new Date().toISOString(),
  };
}

// Buildings

export interface BuildingSummary {
  slug: string;
  name: string;
  localityName: string;
  localitySlug: string;
  yearBuilt: number | null;
  totalFloors: number | null;
  ocStatus: string | null;
  liveListings: number;
}

export interface BuildingPage extends BuildingSummary {
  address: string | null;
  landmark: string | null;
  pincode: string | null;
  wings: string[] | null;
  unitsCount: number | null;
  ccStatus: string | null;
  societyRegistered: boolean | null;
  description: string | null;
  /** CMS search fields (M12); empty when not set. */
  seo: { title?: string; description?: string };
  lat: number | null;
  lng: number | null;
  amenities: string[];
  developerName: string | null;
  listings: CardListing[];
  rentBands: Band[];
  saleBands: Band[];
  computedAt: string;
}

export async function buildingIndex(): Promise<BuildingSummary[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('buildings', tags.sitemap('buildings'));
  tagAllListingReads();
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select b.slug, b.name, mm.name as locality_name, mm.slug as locality_slug, b.year_built, b.total_floors, b.oc_status,
        (select count(*)::int from listings l where l.building_id = b.id and ${PUBLIC}) as n
      from buildings b join micro_markets mm on mm.id = b.micro_market_id
      where b.deleted_at is null and b.is_published
      order by mm.position, b.name`)) as unknown as Row[];
    return rows.map(toBuildingSummary);
  });
}

function toBuildingSummary(r: Row): BuildingSummary {
  return {
    slug: r.slug as string,
    name: r.name as string,
    localityName: r.locality_name as string,
    localitySlug: r.locality_slug as string,
    yearBuilt: (r.year_built as number | null) ?? null,
    totalFloors: (r.total_floors as number | null) ?? null,
    ocStatus: (r.oc_status as string | null) ?? null,
    liveListings: (r.n as number) ?? 0,
  };
}

export async function buildingPage(slug: string): Promise<BuildingPage | null> {
  'use cache';
  cacheLife('hours');
  cacheTag(tags.building(slug), 'buildings');
  tagAllListingReads();
  const orgId = await siteOrgId();
  const data = await withOrg({ orgId }, async (tx) => {
    const [b] = (await tx.execute(sql`
      select b.id, b.slug, b.name, mm.name as locality_name, mm.slug as locality_slug, b.year_built, b.total_floors, b.oc_status,
        b.cc_status, b.address, b.landmark, b.pincode, b.wings, b.units_count, b.society_registered, b.description,
        b.lat::float8 as lat, b.lng::float8 as lng, b.amenity_keys, b.seo, d.name as developer_name,
        (select count(*)::int from listings l where l.building_id = b.id and ${PUBLIC}) as n
      from buildings b join micro_markets mm on mm.id = b.micro_market_id
      left join developers d on d.id = b.developer_id
      where b.slug = ${slug} and b.deleted_at is null and b.is_published limit 1`)) as unknown as Row[];
    if (!b) return null;
    const keys = (b.amenity_keys as string[] | null) ?? [];
    const [am, codes, rent, sale] = await Promise.all([
      keys.length
        ? tx.execute(sql`select name from amenities where key in ${sql.raw(`(${keys.map((k) => `'${k.replace(/'/g, "''")}'`).join(',')})`)} order by name`)
        : Promise.resolve([] as unknown[]),
      tx.execute(sql`select l.code from listings l where l.building_id = ${b.id as string} and ${PUBLIC} order by l.featured desc, l.published_at desc nulls last limit 12`),
      tx.execute(sql`select l.bhk::float8 as bhk, l.rent_paise_monthly as amount, l.carpet_sqft::float8 as carpet from listings l
        where l.building_id = ${b.id as string} and ${PUBLIC} and l.listing_type in ('rent','lease')`),
      tx.execute(sql`select l.bhk::float8 as bhk, l.price_paise as amount, l.carpet_sqft::float8 as carpet from listings l
        where l.building_id = ${b.id as string} and ${PUBLIC} and l.listing_type in ('resale','redevelopment','pre_leased')`),
    ]);
    return {
      b,
      amenities: (am as unknown as Row[]).map((r) => r.name as string),
      codes: (codes as unknown as Row[]).map((r) => r.code as string),
      rentBands: computeBands(toBandInput(rent as unknown as Row[])),
      saleBands: computeBands(toBandInput(sale as unknown as Row[])),
    };
  });
  if (!data) return null;
  const cards = (await Promise.all(data.codes.map((c) => listingCardByCode(c)))).filter((c): c is CardListing => c !== null);
  const b = data.b;
  return {
    ...toBuildingSummary(b),
    address: (b.address as string | null) ?? null,
    landmark: (b.landmark as string | null) ?? null,
    pincode: (b.pincode as string | null) ?? null,
    wings: (b.wings as string[] | null) ?? null,
    unitsCount: (b.units_count as number | null) ?? null,
    ccStatus: (b.cc_status as string | null) ?? null,
    societyRegistered: (b.society_registered as boolean | null) ?? null,
    description: (b.description as string | null) ?? null,
    seo: (b.seo as BuildingPage['seo'] | null) ?? {},
    lat: (b.lat as number | null) ?? null,
    lng: (b.lng as number | null) ?? null,
    amenities: data.amenities,
    developerName: (b.developer_name as string | null) ?? null,
    listings: cards,
    rentBands: data.rentBands,
    saleBands: data.saleBands,
    computedAt: new Date().toISOString(),
  };
}

// Projects

export interface ProjectPage {
  id: string;
  slug: string;
  name: string;
  status: string;
  developerName: string | null;
  localityName: string | null;
  localitySlug: string | null;
  address: string | null;
  reraNumbers: string[];
  reraCheckedAt: string | null;
  launchDate: string | null;
  possessionDate: string | null;
  configurations: { bhk: number; carpetMin: number; carpetMax: number; priceFromPaise?: number }[];
  priceFromPaise: number | null;
  priceToPaise: number | null;
  amenities: string[];
  description: string | null;
  highlights: string[];
  lat: number | null;
  lng: number | null;
  units: CardListing[];
}

export async function projectSlugs(): Promise<string[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('projects', tags.sitemap('projects'));
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = (await tx.execute(sql`select slug from projects where deleted_at is null and is_published order by name`)) as unknown as Row[];
    return rows.map((r) => r.slug as string);
  });
}

export async function projectPage(slug: string): Promise<ProjectPage | null> {
  'use cache';
  cacheLife('hours');
  cacheTag(tags.project(slug), 'projects');
  tagAllListingReads();
  const orgId = await siteOrgId();
  const data = await withOrg({ orgId }, async (tx) => {
    const [p] = (await tx.execute(sql`
      select p.*, p.lat::float8 as lat_f, p.lng::float8 as lng_f, d.name as developer_name, mm.name as locality_name, mm.slug as locality_slug
      from projects p left join developers d on d.id = p.developer_id left join micro_markets mm on mm.id = p.micro_market_id
      where p.slug = ${slug} and p.deleted_at is null and p.is_published limit 1`)) as unknown as Row[];
    if (!p) return null;
    const keys = (p.amenity_keys as string[] | null) ?? [];
    const [am, codes] = await Promise.all([
      keys.length
        ? tx.execute(sql`select name from amenities where key in ${sql.raw(`(${keys.map((k) => `'${k.replace(/'/g, "''")}'`).join(',')})`)} order by name`)
        : Promise.resolve([] as unknown[]),
      tx.execute(sql`select l.code from listings l where l.project_id = ${p.id as string} and ${PUBLIC} order by l.price_paise asc nulls last limit 12`),
    ]);
    return { p, amenities: (am as unknown as Row[]).map((r) => r.name as string), codes: (codes as unknown as Row[]).map((r) => r.code as string) };
  });
  if (!data) return null;
  const { p } = data;
  const units = (await Promise.all(data.codes.map((c) => listingCardByCode(c)))).filter((c): c is CardListing => c !== null);
  const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);
  return {
    id: p.id as string,
    slug: p.slug as string,
    name: p.name as string,
    status: p.status as string,
    developerName: (p.developer_name as string | null) ?? null,
    localityName: (p.locality_name as string | null) ?? null,
    localitySlug: (p.locality_slug as string | null) ?? null,
    address: (p.address as string | null) ?? null,
    reraNumbers: (p.rera_numbers as string[] | null) ?? [],
    reraCheckedAt: iso(p.rera_checked_at),
    launchDate: iso(p.launch_date),
    possessionDate: iso(p.possession_date),
    configurations: (p.configurations as ProjectPage['configurations'] | null) ?? [],
    priceFromPaise: (p.price_from_paise as number | null) ?? null,
    priceToPaise: (p.price_to_paise as number | null) ?? null,
    amenities: data.amenities,
    description: (p.description as string | null) ?? null,
    highlights: (p.highlights as string[] | null) ?? [],
    lat: (p.lat_f as number | null) ?? null,
    lng: (p.lng_f as number | null) ?? null,
    units,
  };
}

// Static pages (about, team, contact, legal). Office facts come from org settings, Section 1 facts only.

export interface SiteFacts {
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  maharera: { holder: string; number: string } | null;
  established: number | null;
  partners: string[];
}

export async function siteFacts(): Promise<SiteFacts> {
  'use cache';
  cacheLife('days');
  cacheTag('site:static', 'site:settings');
  const o = await getSiteOrg();
  return {
    name: o.name, address: o.address, lat: o.lat, lng: o.lng, phone: o.phone, whatsapp: o.whatsapp, email: o.email,
    maharera: o.maharera, established: o.established, partners: o.partners,
  };
}
