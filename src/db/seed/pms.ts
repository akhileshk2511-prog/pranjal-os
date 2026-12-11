// PMS seed: amenities, developers, 25 buildings, ~60 owners and landlords, properties, mandates, 2 project stubs,
// 120 listings (rent, resale, commercial lease, new project, pre-leased) with placeholder photos and price history.
// Everything here is clearly fake: fictional building names, +91 90000 1XXXX numbers, example.com emails.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import {
  amenities, buildings, contacts, developers, listingMedia, listingPublications, listings, mandates, media,
  priceHistory, projects, properties, propertyOwners,
} from '@/db/schema';
import { slugify } from '@/lib/slug';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
type ListingInsert = typeof listings.$inferInsert;
type PropertyInsert = typeof properties.$inferInsert;

/** Deterministic PRNG (mulberry32) so every seed run produces the same data. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!,
    chance: (p: number) => next() < p,
    shuffle: <T,>(xs: T[]): T[] => {
      const out = [...xs];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
  };
}

const LAKH = 100_000 * 100; // paise
const CRORE = 100 * LAKH;
const round = (paise: number, step: number) => Math.round(paise / step) * step;

export const AMENITIES: { key: string; name: string; category: string }[] = [
  { key: 'lift', name: 'Lift', category: 'building' },
  { key: 'power_backup', name: 'Power backup', category: 'building' },
  { key: 'security_24x7', name: '24x7 security', category: 'building' },
  { key: 'cctv', name: 'CCTV', category: 'building' },
  { key: 'gym', name: 'Gym', category: 'building' },
  { key: 'pool', name: 'Swimming pool', category: 'building' },
  { key: 'club_house', name: 'Clubhouse', category: 'building' },
  { key: 'garden', name: 'Garden', category: 'building' },
  { key: 'kids_play', name: 'Kids play area', category: 'building' },
  { key: 'covered_parking', name: 'Covered parking', category: 'building' },
  { key: 'visitor_parking', name: 'Visitor parking', category: 'building' },
  { key: 'fire_safety', name: 'Fire safety', category: 'building' },
  { key: 'intercom', name: 'Intercom', category: 'building' },
  { key: 'piped_gas', name: 'Piped gas', category: 'unit' },
  { key: 'modular_kitchen', name: 'Modular kitchen', category: 'unit' },
  { key: 'ac', name: 'Air conditioning', category: 'unit' },
  { key: 'wardrobes', name: 'Wardrobes', category: 'unit' },
  { key: 'water_purifier', name: 'Water purifier', category: 'unit' },
  { key: 'sea_view', name: 'Sea view', category: 'unit' },
  { key: 'pantry', name: 'Pantry', category: 'commercial' },
  { key: 'conference_room', name: 'Conference room', category: 'commercial' },
  { key: 'washroom_private', name: 'Private washroom', category: 'commercial' },
  { key: 'dg_backup', name: 'DG backup', category: 'commercial' },
  { key: 'rooftop', name: 'Rooftop deck', category: 'project' },
  { key: 'jogging_track', name: 'Jogging track', category: 'project' },
];

/** Fictional buildings placed in real micro-markets. Lat/lng are approximate and offset around each market. */
const BUILDINGS: { name: string; market: string; kind: 'res' | 'com' | 'lux' }[] = [
  { name: 'Sea Breeze Demo Tower', market: 'lokhandwala', kind: 'res' },
  { name: 'Palm Grove Sample CHS', market: 'lokhandwala', kind: 'res' },
  { name: 'Silver Oak Sample Apartments', market: 'lokhandwala', kind: 'res' },
  { name: 'Sky Deck Demo Residency', market: 'lokhandwala', kind: 'lux' },
  { name: 'Harbour View Sample Heights', market: 'versova', kind: 'lux' },
  { name: 'Coral Bay Demo CHS', market: 'versova', kind: 'res' },
  { name: 'Sunset Sample Enclave', market: 'versova', kind: 'res' },
  { name: 'Banyan Court Demo', market: 'four-bungalows', kind: 'res' },
  { name: 'Lotus Sample Residency', market: 'four-bungalows', kind: 'res' },
  { name: 'Marine Crest Demo Tower', market: 'seven-bungalows', kind: 'lux' },
  { name: 'Gulmohar Sample CHS', market: 'seven-bungalows', kind: 'res' },
  { name: 'Orchid Demo Apartments', market: 'oshiwara', kind: 'res' },
  { name: 'Maple Sample Towers', market: 'oshiwara', kind: 'res' },
  { name: 'Oshiwara Demo Business Park', market: 'oshiwara', kind: 'com' },
  { name: 'Evergreen Sample Heights', market: 'veera-desai-road', kind: 'res' },
  { name: 'Studio Row Demo Commercial', market: 'veera-desai-road', kind: 'com' },
  { name: 'Cedar Sample Residency', market: 'veera-desai-road', kind: 'res' },
  { name: 'Riverside Demo CHS', market: 'yari-road', kind: 'res' },
  { name: 'Yari Sample Terraces', market: 'yari-road', kind: 'res' },
  { name: 'Link Square Demo Offices', market: 'dn-nagar', kind: 'com' },
  { name: 'Metro View Sample Apartments', market: 'dn-nagar', kind: 'res' },
  { name: 'JVLR Demo Corporate Centre', market: 'jvlr', kind: 'com' },
  { name: 'Hillside Sample Residency', market: 'jvlr', kind: 'res' },
  { name: 'Juhu Demo Villa Enclave', market: 'juhu', kind: 'lux' },
  { name: 'Goregaon Sample Gardens', market: 'goregaon-west', kind: 'res' },
];

const FIRST = ['Rakesh', 'Sunita', 'Imran', 'Priya', 'Vikram', 'Anjali', 'Farhan', 'Kavita', 'Deepak', 'Meera', 'Sanjay', 'Rekha', 'Arjun', 'Nisha', 'Joseph', 'Pooja', 'Harish', 'Zoya', 'Manoj', 'Lata'];
const LAST = ['Sampleowner', 'Testlandlord', 'Demoowner', 'Placeholder', 'Fakename'];


interface PhotoManifestItem { file: string; tag: string; label: string; width: number; height: number; blurDataUrl: string }

function loadPhotos(): PhotoManifestItem[] {
  return JSON.parse(readFileSync(join(process.cwd(), 'public/seed/photos/manifest.json'), 'utf8')) as PhotoManifestItem[];
}

export interface PmsSeedResult {
  buildings: number;
  owners: number;
  properties: number;
  listings: number;
  media: number;
  mandates: number;
}

export async function seedPms(db: SeedDb, core: CoreSeedResult): Promise<PmsSeedResult> {
  const r = rng(20261212);
  const org = core.orgId;
  const director = core.userIds.meghna!;
  const agents = [core.userIds.asha!, core.userIds.ravi!, core.userIds.neha!];
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const dateStr = (d: Date) => d.toISOString().slice(0, 10);

  await db.insert(amenities).values(AMENITIES.map((a) => ({ organisationId: org, ...a })));

  // Developers and two project stubs (M10 deepens towers, units, pricing).
  const devRows = await db
    .insert(developers)
    .values([
      { organisationId: org, name: 'Sample Developers Pvt Ltd (demo)', slug: 'sample-developers', isPartner: true, description: 'Fictional developer for demo data.' },
      { organisationId: org, name: 'Demo Realty LLP (demo)', slug: 'demo-realty', isPartner: true, description: 'Fictional developer for demo data.' },
    ])
    .returning({ id: developers.id });

  // Buildings
  const marketMeta = await db.select({ id: schema.microMarkets.id, slug: schema.microMarkets.slug, lat: schema.microMarkets.lat, lng: schema.microMarkets.lng }).from(schema.microMarkets);
  const market = new Map(marketMeta.map((m) => [m.slug, m]));
  const buildingRows = await db
    .insert(buildings)
    .values(
      BUILDINGS.map((b, i) => {
        const m = market.get(b.market)!;
        const year = b.kind === 'lux' ? r.int(2012, 2022) : b.kind === 'com' ? r.int(2005, 2018) : r.int(1988, 2016);
        const floors = b.kind === 'lux' ? r.int(28, 45) : b.kind === 'com' ? r.int(8, 16) : r.int(7, 24);
        const amen = b.kind === 'com'
          ? ['lift', 'power_backup', 'security_24x7', 'cctv', 'fire_safety', 'visitor_parking', 'dg_backup']
          : r.shuffle(['lift', 'power_backup', 'security_24x7', 'cctv', 'gym', 'pool', 'club_house', 'garden', 'kids_play', 'covered_parking', 'intercom', 'fire_safety']).slice(0, b.kind === 'lux' ? 11 : r.int(4, 8));
        return {
          organisationId: org,
          name: b.name,
          slug: slugify(b.name),
          microMarketId: m.id,
          developerId: b.kind === 'lux' ? devRows[i % 2]!.id : null,
          address: `Sample Road ${i + 1}, ${b.market.replace(/-/g, ' ')}, Mumbai`,
          landmark: r.pick(['Near metro station', 'Off Link Road', 'Near Infiniti Mall (approx.)', 'Near the beach promenade', 'Off the main road']),
          pincode: b.market === 'juhu' ? '400049' : b.market === 'goregaon-west' ? '400104' : '400053',
          lat: Number(((m.lat ?? 19.136) + (r.next() - 0.5) * 0.008).toFixed(6)),
          lng: Number(((m.lng ?? 72.83) + (r.next() - 0.5) * 0.008).toFixed(6)),
          yearBuilt: year,
          totalFloors: floors,
          wings: r.chance(0.4) ? ['A', 'B'] : [],
          unitsCount: b.kind === 'com' ? r.int(60, 200) : r.int(40, 240),
          ocStatus: r.chance(0.85) ? ('received' as const) : r.pick(['partial', 'pending'] as const),
          ccStatus: 'received' as const,
          societyRegistered: b.kind !== 'com',
          amenityKeys: amen,
          description: `${b.name} is a fictional ${b.kind === 'com' ? 'commercial building' : 'residential society'} used for demo data.`,
          isPublished: true,
          createdBy: director,
        };
      }),
    )
    .returning();

  // Owners and landlords (some own more than one property)
  const ownerRows = await db
    .insert(contacts)
    .values(
      Array.from({ length: 60 }, (_, i) => {
        const first = FIRST[i % FIRST.length]!;
        const last = LAST[Math.floor(i / FIRST.length) % LAST.length]!;
        const n = 10_000 + i + 1;
        const roles: ('owner' | 'landlord')[] = i % 3 === 0 ? ['owner', 'landlord'] : i % 2 === 0 ? ['landlord'] : ['owner'];
        return {
          organisationId: org,
          firstName: first,
          lastName: last,
          fullName: `${first} ${last}`,
          primaryPhone: `+919000${String(n).padStart(6, '0')}`,
          phoneNormalized: `9000${String(n).padStart(6, '0')}`,
          primaryEmail: `${first.toLowerCase()}.${last.toLowerCase()}${i + 1}@example.com`,
          roles,
          language: r.pick(['en', 'hi', 'mr']),
          isNri: i % 11 === 0,
          city: i % 11 === 0 ? 'Dubai' : 'Mumbai',
          ownerUserId: agents[i % 3],
          notes: 'Demo owner contact.',
          createdBy: director,
        };
      }),
    )
    .returning({ id: contacts.id, fullName: contacts.fullName });

  // Plan the 120 listings: [listingType, count]
  type Plan = { type: ListingInsert['listingType']; seg: 'residential' | 'commercial' };
  const plan: Plan[] = [
    ...Array.from({ length: 50 }, () => ({ type: 'rent' as const, seg: 'residential' as const })),
    ...Array.from({ length: 38 }, () => ({ type: 'resale' as const, seg: 'residential' as const })),
    ...Array.from({ length: 16 }, () => ({ type: 'lease' as const, seg: 'commercial' as const })),
    ...Array.from({ length: 12 }, () => ({ type: 'new_project' as const, seg: 'residential' as const })),
    ...Array.from({ length: 4 }, () => ({ type: 'pre_leased' as const, seg: 'commercial' as const })),
  ];

  const resBuildings = buildingRows.filter((b) => !BUILDINGS.find((x) => x.name === b.name && x.kind === 'com'));
  const comBuildings = buildingRows.filter((b) => BUILDINGS.find((x) => x.name === b.name && x.kind === 'com'));
  const luxNames = new Set(BUILDINGS.filter((b) => b.kind === 'lux').map((b) => b.name));

  // Project stubs live in two luxury buildings
  const projBuildings = buildingRows.filter((b) => luxNames.has(b.name)).slice(0, 2);
  const projectRows = await db
    .insert(projects)
    .values(
      projBuildings.map((b, i) => ({
        organisationId: org,
        name: i === 0 ? 'Sample Skyline Residences (demo project)' : 'Demo Bayfront Towers (demo project)',
        slug: i === 0 ? 'sample-skyline-residences' : 'demo-bayfront-towers',
        developerId: devRows[i]!.id,
        microMarketId: b.microMarketId,
        address: b.address,
        lat: b.lat,
        lng: b.lng,
        reraNumbers: [i === 0 ? 'P5180000DEMO1' : 'P5180000DEMO2'],
        reraCheckedAt: daysAgo(10),
        status: i === 0 ? ('under_construction' as const) : ('launched' as const),
        possessionDate: i === 0 ? '2028-12-31' : '2029-06-30',
        configurations: [
          { bhk: 2, carpetMin: 720, carpetMax: 810, priceFromPaise: 2.6 * CRORE },
          { bhk: 3, carpetMin: 1050, carpetMax: 1220, priceFromPaise: 3.9 * CRORE },
        ],
        priceFromPaise: 2.6 * CRORE,
        priceToPaise: 5.4 * CRORE,
        amenityKeys: ['rooftop', 'pool', 'gym', 'club_house', 'jogging_track', 'kids_play'],
        description: 'Fictional new project used for demo data. RERA numbers are placeholders.',
        highlights: ['Placeholder highlight one', 'Placeholder highlight two'],
        isMandated: true,
        isPublished: true,
        createdBy: director,
      })),
    )
    .returning({ id: projects.id, microMarketId: projects.microMarketId });

  // Properties + listings
  const propertyValues: PropertyInsert[] = [];
  const meta: { plan: Plan; building: (typeof buildingRows)[number]; bhk: number | null; carpet: number; ptype: PropertyInsert['propertyType']; lux: boolean }[] = [];
  let resCursor = 0;
  plan.forEach((p, i) => {
    const commercial = p.seg === 'commercial';
    const building = commercial
      ? comBuildings[i % comBuildings.length]!
      : p.type === 'new_project'
        ? projBuildings[i % 2]!
        : resBuildings[resCursor++ % resBuildings.length]!;
    const lux = luxNames.has(building.name);
    let bhk: number | null = null;
    let carpet: number;
    let ptype: PropertyInsert['propertyType'] = 'apartment';
    if (commercial) {
      ptype = r.pick(['office', 'office', 'shop', 'showroom'] as const);
      carpet = r.int(4, 30) * 100;
    } else {
      bhk = lux && r.chance(0.5) ? r.pick([3, 4, 5]) : r.pick([1, 2, 2, 2, 3, 3]);
      if (lux && bhk >= 4 && r.chance(0.3)) ptype = 'penthouse';
      if (building.name.includes('Villa')) ptype = 'villa';
      if (!lux && r.chance(0.04)) {
        ptype = 'studio';
        bhk = 1;
      }
      carpet = Math.round((bhk === 1 ? r.int(380, 520) : bhk === 2 ? r.int(620, 860) : bhk === 3 ? r.int(950, 1350) : r.int(1600, 3200)) / 5) * 5;
    }
    const floor = r.int(1, Math.max(2, (building.totalFloors ?? 10) - 1));
    const furnishing = commercial ? r.pick(['bare_shell', 'warm_shell', 'plug_and_play', 'fully_furnished'] as const) : r.pick(['unfurnished', 'semi_furnished', 'semi_furnished', 'fully_furnished'] as const);
    propertyValues.push({
      organisationId: org,
      buildingId: building.id,
      microMarketId: building.microMarketId,
      propertyType: ptype,
      segment: p.seg,
      wing: building.wings.length ? r.pick(building.wings) : null,
      unitNumber: String(floor * 100 + r.int(1, 8)), // private, never public
      floorNumber: floor,
      totalFloors: building.totalFloors,
      bhk,
      bathrooms: bhk ? Math.max(1, Math.min(bhk + (r.chance(0.5) ? 1 : 0), bhk + 1)) : r.int(1, 2),
      balconies: bhk ? r.int(0, Math.min(3, bhk)) : 0,
      carpetSqft: carpet,
      builtUpSqft: Math.round(carpet * 1.2),
      superBuiltUpSqft: Math.round(carpet * 1.35),
      facing: r.pick(['north', 'south', 'east', 'west', 'north_east', 'north_west', 'south_east', 'south_west'] as const),
      view: lux ? r.pick(['Sea view', 'City view', 'Partial sea view']) : r.pick(['Garden view', 'City view', 'Internal', null]),
      furnishing,
      furnishingInventory: furnishing === 'fully_furnished'
        ? [{ item: 'Air conditioner', qty: bhk ?? 2 }, { item: 'Wardrobe', qty: bhk ?? 1 }, { item: 'Refrigerator', qty: 1 }, { item: 'Washing machine', qty: 1 }, { item: 'Sofa set', qty: 1 }]
        : furnishing === 'semi_furnished' ? [{ item: 'Wardrobe', qty: bhk ?? 1 }, { item: 'Modular kitchen', qty: 1 }] : [],
      coveredParking: commercial ? r.int(0, 3) : r.int(0, lux ? 3 : 1),
      openParking: r.int(0, 1),
      ageYears: building.yearBuilt ? now.getFullYear() - building.yearBuilt : null,
      ocStatus: building.ocStatus,
      ccStatus: building.ccStatus,
      address: building.address,
      lat: building.lat,
      lng: building.lng,
      maintenancePaiseMonthly: round((commercial ? carpet * r.int(8, 14) : carpet * r.int(5, lux ? 14 : 9)) * 100, 50000),
      propertyTaxPaiseYearly: round(carpet * r.int(20, 45) * 100, 100000),
      amenityKeys: commercial ? ['pantry', 'washroom_private', 'conference_room'].slice(0, r.int(1, 3)) : r.shuffle(['piped_gas', 'modular_kitchen', 'ac', 'wardrobes', 'water_purifier']).slice(0, r.int(1, 4)).concat(lux ? ['sea_view'] : []),
      keysLocation: r.pick(['With owner', 'Office key cabinet K-12', 'With security desk', 'With agent']),
      workstations: commercial && ptype === 'office' ? Math.round(carpet / 60) : null,
      cabins: commercial && ptype === 'office' ? r.int(1, 4) : null,
      powerLoadKw: commercial ? r.int(10, 60) : null,
      internalNotes: 'Demo property.',
      createdBy: director,
    });
    meta.push({ plan: p, building, bhk, carpet, ptype, lux });
  });
  const propertyRows = await db.insert(properties).values(propertyValues).returning({ id: properties.id });

  // Owners: assign one owner (sometimes a co-owner) per property, cycling so some owners hold several properties.
  const ownerLinks: (typeof propertyOwners.$inferInsert)[] = [];
  const ownerOf: string[] = [];
  propertyRows.forEach((p, i) => {
    if (meta[i]!.plan.type === 'new_project') {
      ownerOf.push('');
      return; // developer inventory, no individual owner yet
    }
    const o = ownerRows[(i * 13) % ownerRows.length]!;
    ownerOf.push(o.id);
    ownerLinks.push({ organisationId: org, propertyId: p.id, contactId: o.id, relation: 'owner', isPrimary: true, sharePercent: 100 });
    if (i % 9 === 0) {
      const co = ownerRows[(i * 13 + 7) % ownerRows.length]!;
      if (co.id !== o.id) {
        ownerLinks.push({ organisationId: org, propertyId: p.id, contactId: co.id, relation: 'co_owner', isPrimary: false, sharePercent: 50 });
        ownerLinks[ownerLinks.length - 2]!.sharePercent = 50;
      }
    }
  });
  await db.insert(propertyOwners).values(ownerLinks);

  // Mandates for about 60% of owner-held properties
  const mandateValues: (typeof mandates.$inferInsert)[] = [];
  const mandateIdx: number[] = [];
  propertyRows.forEach((p, i) => {
    if (!ownerOf[i] || i % 5 === 1 || i % 5 === 3) return;
    const start = daysAgo(r.int(10, 200));
    const months = r.pick([3, 6, 11]);
    const end = new Date(start.getTime() + months * 30 * 86_400_000);
    const rent = meta[i]!.plan.type === 'rent' || meta[i]!.plan.type === 'lease';
    mandateValues.push({
      organisationId: org,
      propertyId: p.id,
      ownerContactId: ownerOf[i]!,
      kind: i % 4 === 0 ? 'exclusive' : 'non_exclusive',
      status: end < now ? 'expired' : 'active',
      startDate: dateStr(start),
      endDate: dateStr(end),
      commissionPercent: rent ? null : r.pick([1, 1.5, 2]),
      commissionMonths: rent ? 1 : null,
      commissionTerms: rent ? 'One month rent from each side (demo terms)' : 'Percentage of agreement value (demo terms)',
      signedAt: start,
      createdBy: director,
    });
    mandateIdx.push(i);
  });
  const mandateRows = await db.insert(mandates).values(mandateValues).returning({ id: mandates.id });
  const mandateFor = new Map<number, { id: string; exclusive: boolean }>();
  mandateIdx.forEach((i, k) => mandateFor.set(i, { id: mandateRows[k]!.id, exclusive: mandateValues[k]!.kind === 'exclusive' }));

  // Listings
  const counters: Record<string, number> = { R: 1000, S: 1000, L: 1000, N: 1000, C: 1000 };
  const marketName = new Map(marketMeta.map((m) => [m.id, m.slug]));
  const nice = (slug: string) => slug.split('-').map((w) => (w === 'dn' ? 'D.N.' : w === 'jvlr' ? 'JVLR' : w[0]!.toUpperCase() + w.slice(1))).join(' ');
  const listingValues: ListingInsert[] = [];
  const priceDrops: { idx: number; field: 'price' | 'rent'; oldPaise: number; newPaise: number; at: Date }[] = [];
  meta.forEach((m, i) => {
    const { plan: p, building, bhk, carpet, ptype, lux } = m;
    const letter = p.type === 'rent' ? 'R' : p.type === 'resale' ? 'S' : p.type === 'new_project' ? 'N' : p.seg === 'commercial' && p.type === 'lease' ? 'L' : 'C';
    counters[letter]! += 1;
    const code = `PP-${letter}-${counters[letter]}`;
    const loc = nice(marketName.get(building.microMarketId) ?? 'andheri-west');
    const kind = ptype === 'apartment' ? 'Flat' : ptype === 'penthouse' ? 'Penthouse' : ptype === 'studio' ? 'Studio' : ptype === 'villa' ? 'Villa' : ptype === 'office' ? 'Office' : ptype === 'shop' ? 'Shop' : 'Showroom';
    const bhkLabel = bhk ? (ptype === 'studio' ? '' : `${bhk} BHK `) : '';
    const purpose = p.type === 'rent' ? 'for Rent' : p.type === 'lease' ? 'for Lease' : p.type === 'pre_leased' ? 'Pre-leased, for Sale' : p.type === 'new_project' ? 'in New Project' : 'for Sale';
    const title = `${bhkLabel}${kind} ${purpose} in ${loc}${commercialArea(p.seg, carpet)}`;

    let pricePaise: number | null = null;
    let rentPaise: number | null = null;
    let depositPaise: number | null = null;
    if (p.type === 'rent') {
      const base = bhk === 1 ? r.int(42, 62) : bhk === 2 ? r.int(70, 110) : bhk === 3 ? r.int(130, 220) : r.int(300, 650);
      rentPaise = round(base * 1000 * 100 * (lux ? 1.35 : 1), 100000);
      depositPaise = rentPaise * r.pick([3, 4, 5, 6]);
    } else if (p.type === 'lease') {
      rentPaise = round(carpet * r.int(150, 260) * 100, 500000);
      depositPaise = rentPaise * r.pick([6, 9, 12]);
    } else if (p.type === 'pre_leased') {
      pricePaise = round(carpet * r.int(28000, 42000) * 100, 10 * LAKH);
      rentPaise = round(pricePaise * 0.07 / 12, 100000);
    } else {
      const psf = lux ? r.int(48000, 75000) : r.int(26000, 41000);
      pricePaise = round(carpet * psf * 100, 5 * LAKH);
      if (bhk && bhk >= 4 && lux) pricePaise = Math.min(Math.max(pricePaise, 8 * CRORE), 15 * CRORE);
      else if (!lux) pricePaise = Math.min(Math.max(pricePaise, 1.2 * CRORE), 4 * CRORE);
    }

    const sale = pricePaise !== null && p.type !== 'pre_leased';
    let status: ListingInsert['status'] = 'available';
    const roll = r.next();
    if (roll < 0.06) status = 'draft';
    else if (roll < 0.11) status = 'on_hold';
    else if (roll < 0.17) status = sale ? 'under_offer' : 'available';
    else if (roll < 0.24) status = p.type === 'rent' || p.type === 'lease' ? 'rented' : 'sold';
    else if (roll < 0.27) status = 'off_market';
    else if (roll < 0.29) status = 'expired';
    const published = status === 'available' || status === 'under_offer' || status === 'on_hold';
    const createdAt = daysAgo(r.int(2, 180));

    // ~20% of live listings had a price drop
    let previousPricePaise: number | null = null;
    let priceChangedAt: Date | null = null;
    if (published && r.chance(0.2)) {
      const cur = (pricePaise ?? rentPaise)!;
      const old = round(cur * (1 + r.int(3, 9) / 100), pricePaise ? LAKH : 100000);
      previousPricePaise = old;
      priceChangedAt = daysAgo(r.int(1, 20));
      priceDrops.push({ idx: i, field: pricePaise && p.type !== 'pre_leased' ? 'price' : 'rent', oldPaise: old, newPaise: cur, at: priceChangedAt });
    }

    const mand = mandateFor.get(i);
    const projectIdx = p.type === 'new_project' ? projectRows.findIndex((pr) => pr.microMarketId === building.microMarketId) : -1;
    const photoReady = r.chance(0.75);
    listingValues.push({
      organisationId: org,
      code,
      slug: `${slugify(title)}-${code.toLowerCase()}`,
      propertyId: propertyRows[i]!.id,
      projectId: projectIdx >= 0 ? projectRows[projectIdx]!.id : null,
      mandateId: mand?.id ?? null,
      listingType: p.type,
      status,
      title,
      description: describe(p.type, bhk, kind, loc, building.name, carpet),
      highlights: [
        lux ? 'Sea-facing living room (demo)' : 'Well-ventilated layout (demo)',
        r.pick(['Close to metro station', 'Walk to market', 'Quiet lane', 'Corner unit']),
        `Floor ${propertyValues[i]!.floorNumber} of ${propertyValues[i]!.totalFloors}`,
      ],
      pricePaise,
      rentPaiseMonthly: rentPaise,
      depositPaise,
      maintenanceIncluded: p.type === 'rent' ? r.chance(0.4) : null,
      priceQualifier: p.type === 'new_project' ? 'starting_from' : r.pick(['negotiable', 'negotiable', 'fixed', 'all_inclusive'] as const),
      pricePerSqftPaise: pricePaise ? Math.round(pricePaise / carpet) : p.type === 'lease' && rentPaise ? Math.round(rentPaise / carpet) : null,
      brokerageTerms: p.type === 'rent' || p.type === 'lease' ? 'One month rent' : '1% of agreement value',
      brokeragePercent: p.type === 'rent' || p.type === 'lease' ? null : 1,
      brokerageMonths: p.type === 'rent' || p.type === 'lease' ? 1 : null,
      availableFrom: dateStr(new Date(now.getTime() + r.int(-10, 60) * 86_400_000)),
      lockInMonths: p.type === 'rent' ? r.pick([6, 11, 11]) : p.type === 'lease' ? r.pick([12, 24, 36]) : null,
      preferredTenants: p.type === 'rent' ? r.pick([['any'], ['family'], ['family', 'working_professionals'], ['company_lease']] as const) : p.type === 'lease' ? ['company_lease'] : [],
      petPolicy: p.type === 'rent' ? r.pick(['allowed', 'not_allowed', 'negotiable'] as const) : null,
      exclusive: mand?.exclusive ?? false,
      agentUserId: p.seg === 'commercial' ? core.userIds.neha! : agents[i % 2],
      microMarketId: building.microMarketId,
      buildingId: building.id,
      propertyType: ptype,
      segment: p.seg,
      bhk,
      carpetSqft: carpet,
      furnishing: propertyValues[i]!.furnishing ?? null,
      floorNumber: propertyValues[i]!.floorNumber ?? null,
      parkingCount: (propertyValues[i]!.coveredParking ?? 0) + (propertyValues[i]!.openParking ?? 0),
      lat: building.lat,
      lng: building.lng,
      isPublished: published,
      publishedAt: published ? createdAt : null,
      headline: null,
      featured: published && i % 9 === 0,
      displayPriceRule: lux && r.chance(0.3) ? 'on_request' : 'show',
      hideUnitNumber: true,
      videoUrl: null,
      photoReady,
      photoReadiness: { cover: true, living: photoReady, bedrooms: photoReady, kitchen: r.chance(0.8), floor_plan: r.chance(0.4) },
      verifiedAt: published && r.chance(0.7) ? daysAgo(r.int(1, 30)) : null,
      verifiedBy: director,
      lastVisitedAt: daysAgo(r.int(1, 45)),
      expiresAt: new Date(createdAt.getTime() + 120 * 86_400_000),
      previousPricePaise,
      priceChangedAt,
      viewCount: published ? r.int(20, 900) : 0,
      enquiryCount: published ? r.int(0, 40) : 0,
      shareCount: r.int(0, 25),
      visitCount: r.int(0, 12),
      internalNotes: 'Demo listing. Photos are placeholders.',
      createdAt,
      createdBy: director,
    });
  });
  const listingRows = await db.insert(listings).values(listingValues).returning({ id: listings.id, isPublished: listings.isPublished });

  // Photos: one media row per (listing, photo) so each listing can reorder and caption independently.
  const photos = loadPhotos();
  const byTag = new Map<string, PhotoManifestItem[]>();
  for (const p of photos) byTag.set(p.tag, [...(byTag.get(p.tag) ?? []), p]);
  const mediaValues: (typeof media.$inferInsert)[] = [];
  const linkPlan: { listing: number; position: number; tag: string; label: string }[] = [];
  meta.forEach((m, i) => {
    const tags = m.plan.seg === 'commercial'
      ? ['office', 'office', 'building', 'amenity', 'view', 'bathroom']
      : ['living', 'bedroom_1', 'kitchen', 'bathroom', 'balcony', 'bedroom_2', 'view', 'building', 'amenity'];
    const count = r.int(4, Math.min(10, tags.length + 1));
    for (let k = 0; k < count; k++) {
      const tag = tags[k % tags.length]!;
      const options = byTag.get(tag) ?? photos;
      const ph = options[(i + k) % options.length]!;
      mediaValues.push({
        organisationId: org,
        kind: 'image',
        bucket: 'seed', // served from /public/seed/photos (url = '/' + storageKey)
        storageKey: `seed/photos/${ph.file}#${i}-${k}`,
        isPublic: true,
        originalName: ph.file,
        mime: 'image/jpeg',
        sizeBytes: 18_000,
        width: ph.width,
        height: ph.height,
        alt: `${ph.label} (placeholder photo)`,
        caption: ph.label,
        tags: ['placeholder', 'seed'],
        blurDataUrl: ph.blurDataUrl,
        exifStripped: true,
        createdBy: director,
      });
      linkPlan.push({ listing: i, position: k, tag, label: ph.label });
    }
  });
  const mediaRows: { id: string }[] = [];
  for (let i = 0; i < mediaValues.length; i += 400) {
    mediaRows.push(...(await db.insert(media).values(mediaValues.slice(i, i + 400)).returning({ id: media.id })));
  }
  const lmValues: (typeof listingMedia.$inferInsert)[] = linkPlan.map((l, k) => ({
    organisationId: org,
    listingId: listingRows[l.listing]!.id,
    mediaId: mediaRows[k]!.id,
    role: 'photo',
    roomTag: l.tag,
    caption: l.label,
    alt: `${l.label} (placeholder photo)`,
    position: l.position,
    isCover: l.position === 0,
    isActualPhoto: true,
    isPublic: true,
  }));
  for (let i = 0; i < lmValues.length; i += 400) await db.insert(listingMedia).values(lmValues.slice(i, i + 400));

  if (priceDrops.length) {
    await db.insert(priceHistory).values(
      priceDrops.map((d) => ({ organisationId: org, listingId: listingRows[d.idx]!.id, field: d.field, oldPaise: d.oldPaise, newPaise: d.newPaise, createdAt: d.at, createdBy: director })),
    );
  }
  const pubs = listingRows.filter((l) => l.isPublished);
  await db.insert(listingPublications).values(pubs.map((l) => ({ organisationId: org, listingId: l.id, channel: 'website' as const, status: 'live' as const, publishedAt: now, lastSyncedAt: now })));

  // Building stats for society pages (rent and sale bands from the seeded listings)
  // left to the listing writer (lane X) and the website (M3); counts are computed live there.

  return {
    buildings: buildingRows.length,
    owners: ownerRows.length,
    properties: propertyRows.length,
    listings: listingRows.length,
    media: mediaRows.length,
    mandates: mandateRows.length,
  };
}

function commercialArea(seg: string, carpet: number): string {
  return seg === 'commercial' ? `, ${carpet.toLocaleString('en-IN')} sq ft` : '';
}

function describe(type: string, bhk: number | null, kind: string, loc: string, building: string, carpet: number): string {
  const what = bhk ? `${bhk} BHK ${kind.toLowerCase()}` : kind.toLowerCase();
  const use = type === 'rent' ? 'available on leave and licence' : type === 'lease' ? 'available on lease' : type === 'new_project' ? 'in a new project' : 'available for sale';
  return `A ${what} of about ${carpet.toLocaleString('en-IN')} sq ft carpet in ${building}, ${loc}, ${use}. This is demo text for a fictional listing; details are placeholders until real inventory is imported.`;
}
