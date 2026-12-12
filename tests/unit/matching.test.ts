import { describe, expect, it } from 'vitest';
import { areAdjacent, formatKm, haversineKm, neighboursOf } from '@/modules/matching/geo';
import {
  bandFor,
  compactINR,
  listingTypesFor,
  rankMatches,
  scoreMatch,
  type ListingFacts,
  type MarketInfo,
  type MatchContext,
  type RequirementFacts,
} from '@/modules/matching/service';

const L = 100; // paise per rupee
const LAKH = 1_00_000 * L;
const CR = 1_00_00_000 * L;

const M = (id: string, slug: string, name: string, lat: number, lng: number, parentId: string | null = 'aw'): MarketInfo => ({
  id,
  slug,
  name,
  parentId,
  lat,
  lng,
});
const markets = new Map<string, MarketInfo>(
  [
    M('aw', 'andheri-west', 'Andheri West', 19.1364, 72.8296, null),
    M('lok', 'lokhandwala', 'Lokhandwala', 19.143, 72.825),
    M('osh', 'oshiwara', 'Oshiwara', 19.149, 72.835),
    M('ver', 'versova', 'Versova', 19.131, 72.815),
    M('vdr', 'veera-desai-road', 'Veera Desai Road', 19.138, 72.837),
    M('dn', 'dn-nagar', 'D.N. Nagar', 19.125, 72.832),
    M('gor', 'goregaon-west', 'Goregaon West', 19.165, 72.843, null),
    M('jog', 'jogeshwari-west', 'Jogeshwari West', 19.138, 72.846, null),
    M('kan', 'kandivali-west', 'Kandivali West', 19.204, 72.841, null),
    M('san', 'santacruz-west', 'Santacruz West', 19.081, 72.837, null),
  ].map((m) => [m.id, m]),
);
const ctx: MatchContext = { markets };

function rentListing(over: Partial<ListingFacts> = {}): ListingFacts {
  return {
    id: 'l1',
    listingType: 'rent',
    status: 'available',
    segment: 'residential',
    propertyType: 'apartment',
    bhk: 2,
    carpetSqft: 750,
    pricePaise: null,
    rentPaiseMonthly: 85_000 * L,
    depositPaise: 4 * LAKH,
    microMarketId: 'lok',
    lat: null,
    lng: null,
    furnishing: 'semi_furnished',
    parkingCount: 1,
    availableFrom: '2027-01-01',
    petPolicy: 'allowed',
    preferredTenants: [],
    projectId: null,
    ...over,
  };
}

function tenant(over: Partial<RequirementFacts> = {}): RequirementFacts {
  return {
    id: 'r1',
    intent: 'rent',
    segment: 'residential',
    propertyTypes: [],
    bhkMin: 2,
    bhkMax: 2,
    carpetMinSqft: 700,
    carpetMaxSqft: null,
    budgetMinPaise: null,
    budgetMaxPaise: null,
    rentMaxPaise: 90_000 * L,
    depositMaxPaise: 5 * LAKH,
    microMarketIds: ['lok'],
    projectIds: [],
    moveInBy: '2027-01-15',
    furnishing: ['semi_furnished', 'fully_furnished'],
    parkingRequired: 1,
    petsRequired: null,
    tenantProfile: 'family',
    ...over,
  };
}

function saleListing(over: Partial<ListingFacts> = {}): ListingFacts {
  return rentListing({
    listingType: 'resale',
    rentPaiseMonthly: null,
    depositPaise: null,
    pricePaise: 2.5 * CR,
    availableFrom: null,
    ...over,
  });
}

function buyer(over: Partial<RequirementFacts> = {}): RequirementFacts {
  return tenant({
    intent: 'buy',
    rentMaxPaise: null,
    depositMaxPaise: null,
    budgetMinPaise: 2 * CR,
    budgetMaxPaise: 2.6 * CR,
    moveInBy: null,
    tenantProfile: null,
    ...over,
  });
}

const labels = (r: ReturnType<typeof scoreMatch>) => r?.reasons.map((x) => x.label) ?? [];

describe('geo', () => {
  it('adjacency is symmetric', () => {
    expect(areAdjacent('lokhandwala', 'oshiwara')).toBe(true);
    expect(areAdjacent('oshiwara', 'lokhandwala')).toBe(true);
    expect(areAdjacent('lokhandwala', 'kandivali-west')).toBe(false);
    expect(neighboursOf('versova')).toContain('yari-road');
  });
  it('haversine Lokhandwala to Goregaon West is about 3 km', () => {
    const km = haversineKm({ lat: 19.143, lng: 72.825 }, { lat: 19.165, lng: 72.843 });
    expect(km).toBeGreaterThan(2.5);
    expect(km).toBeLessThan(3.5);
  });
  it('formats distances', () => {
    expect(formatKm(0.42)).toBe('400 m');
    expect(formatKm(2.1)).toBe('2 km');
    expect(formatKm(3.3)).toBe('3.5 km');
  });
});

describe('helpers', () => {
  it('compact rupees for reasons', () => {
    expect(compactINR(5 * LAKH)).toBe('₹5L');
    expect(compactINR(8000 * L)).toBe('₹8K');
    expect(compactINR(1.2 * CR)).toBe('₹1.2Cr');
  });
  it('bands', () => {
    expect(bandFor(92)).toBe('strong');
    expect(bandFor(80)).toBe('strong');
    expect(bandFor(65)).toBe('good');
    expect(bandFor(45)).toBe('fair');
    expect(bandFor(39)).toBeNull();
  });
  it('intent to listing types', () => {
    expect(listingTypesFor('rent', 'residential')).toEqual(['rent']);
    expect(listingTypesFor('rent', 'commercial')).toContain('lease');
    expect(listingTypesFor('invest', 'residential')).toContain('pre_leased');
    expect(listingTypesFor('sell', 'residential')).toEqual([]);
  });
});

describe('scoreMatch: hard filters', () => {
  it('drops rent listing for a buyer', () => {
    expect(scoreMatch(rentListing(), buyer(), ctx)).toBeNull();
  });
  it('drops sold or draft listings', () => {
    expect(scoreMatch(rentListing({ status: 'rented' }), tenant(), ctx)).toBeNull();
    expect(scoreMatch(rentListing({ status: 'draft' }), tenant(), ctx)).toBeNull();
  });
  it('drops commercial for a residential tenant', () => {
    expect(scoreMatch(rentListing({ segment: 'commercial', propertyType: 'office' }), tenant(), ctx)).toBeNull();
  });
  it('drops wrong property type when types are specified', () => {
    expect(scoreMatch(rentListing({ propertyType: 'villa' }), tenant({ propertyTypes: ['apartment'] }), ctx)).toBeNull();
  });
  it('drops more than 25% over budget', () => {
    expect(scoreMatch(rentListing({ rentPaiseMonthly: 1_20_000 * L }), tenant(), ctx)).toBeNull();
  });
  it('drops BHK off by more than one', () => {
    expect(scoreMatch(rentListing({ bhk: 4 }), tenant(), ctx)).toBeNull();
  });
  it('drops listings far from every preferred area', () => {
    expect(scoreMatch(rentListing({ microMarketId: 'kan' }), tenant(), ctx)).toBeNull();
  });
});

describe('scoreMatch: scores and reasons', () => {
  it('perfect rental is Strong with positive reasons', () => {
    const m = scoreMatch(rentListing(), tenant(), ctx)!;
    expect(m.band).toBe('strong');
    expect(m.score).toBeGreaterThanOrEqual(90);
    expect(labels(m)).toContain('In Lokhandwala');
    expect(labels(m)).toContain('2 BHK as wanted');
    expect(labels(m)).toContain('Available by move-in date');
    expect(m.reasons.every((r) => r.kind === 'plus')).toBe(true);
  });

  it('rent under budget says how much', () => {
    const m = scoreMatch(rentListing({ rentPaiseMonthly: 82_000 * L }), tenant(), ctx)!;
    expect(labels(m)).toContain('₹8K/month under budget');
  });

  it('rent over budget says how much per month and costs points', () => {
    const base = scoreMatch(rentListing(), tenant(), ctx)!;
    const m = scoreMatch(rentListing({ rentPaiseMonthly: 98_000 * L }), tenant(), ctx)!;
    expect(labels(m)).toContain('₹8K/month over budget');
    expect(m.score).toBeLessThan(base.score);
    expect(m.reasons[0]!.code).toBe('over_budget'); // biggest impact first
  });

  it('sale over budget reads like "₹5L over budget"', () => {
    const m = scoreMatch(saleListing({ pricePaise: 2.65 * CR }), buyer(), ctx)!;
    expect(labels(m)).toContain('₹5L over budget');
  });

  it('sale within budget', () => {
    const m = scoreMatch(saleListing({ pricePaise: 2.55 * CR }), buyer(), ctx)!;
    expect(labels(m)).toContain('Within budget');
  });

  it('sale below budget range', () => {
    const m = scoreMatch(saleListing({ pricePaise: 1.9 * CR }), buyer(), ctx)!;
    expect(labels(m)).toContain('₹10L below the budget range');
  });

  it('parent market preference counts children as exact', () => {
    const m = scoreMatch(rentListing({ microMarketId: 'osh' }), tenant({ microMarketIds: ['aw'] }), ctx)!;
    expect(labels(m)).toContain('In Oshiwara');
  });

  it('neighbouring market is Next to', () => {
    const m = scoreMatch(rentListing({ microMarketId: 'osh' }), tenant(), ctx)!;
    expect(labels(m)).toContain('Next to Lokhandwala');
    expect(m.score).toBeLessThan(scoreMatch(rentListing(), tenant(), ctx)!.score);
  });

  it('non adjacent nearby market reports distance', () => {
    const m = scoreMatch(rentListing({ microMarketId: 'gor' }), tenant(), ctx)!;
    expect(labels(m).some((s) => /km from preferred area$/.test(s))).toBe(true);
    expect(labels(m)).toContain('3 km from preferred area');
  });

  it('uses the listing pin over the market centre when present', () => {
    const m = scoreMatch(rentListing({ microMarketId: 'gor', lat: 19.146, lng: 72.828 }), tenant(), ctx)!;
    expect(labels(m)).toContain('500 m from preferred area');
  });

  it('BHK one more than wanted', () => {
    const m = scoreMatch(rentListing({ bhk: 3, rentPaiseMonthly: 88_000 * L }), tenant(), ctx)!;
    expect(labels(m)).toContain('3 BHK, wanted 2 BHK');
  });

  it('BHK range label', () => {
    const m = scoreMatch(rentListing({ bhk: 1 }), tenant({ bhkMin: 2, bhkMax: 3 }), ctx)!;
    expect(labels(m)).toContain('1 BHK, wanted 2 BHK to 3 BHK');
  });

  it('smaller carpet', () => {
    const m = scoreMatch(rentListing({ carpetSqft: 620 }), tenant(), ctx)!;
    expect(labels(m)).toContain('80 sq ft smaller than wanted');
  });

  it('furnishing mismatch', () => {
    const m = scoreMatch(rentListing({ furnishing: 'unfurnished' }), tenant(), ctx)!;
    expect(labels(m)).toContain('Unfurnished, wanted semi furnished or fully furnished');
  });

  it('no parking', () => {
    const m = scoreMatch(rentListing({ parkingCount: 0 }), tenant(), ctx)!;
    expect(labels(m)).toContain('No parking');
  });

  it('available late', () => {
    const m = scoreMatch(rentListing({ availableFrom: '2027-02-04' }), tenant(), ctx)!;
    expect(labels(m)).toContain('Available 20 days after move-in date');
  });

  it('pets not allowed is a strong negative', () => {
    const m = scoreMatch(rentListing({ petPolicy: 'not_allowed' }), tenant({ petsRequired: true }), ctx);
    expect(labels(m)).toContain('Pets not allowed');
  });

  it('deposit above limit', () => {
    const m = scoreMatch(rentListing({ depositPaise: 6 * LAKH }), tenant(), ctx)!;
    expect(labels(m)).toContain('Deposit ₹1L above limit');
  });

  it('tenant profile mismatch is a penalty, not a filter', () => {
    const m = scoreMatch(rentListing({ preferredTenants: ['company_lease'] }), tenant(), ctx)!;
    expect(labels(m)).toContain('Owner prefers a different tenant profile');
  });

  it('a requirement with no budget, area or size is capped at Fair and says why', () => {
    const r = tenant({
      bhkMin: null,
      bhkMax: null,
      carpetMinSqft: null,
      microMarketIds: [],
      furnishing: [],
      parkingRequired: null,
      moveInBy: null,
      rentMaxPaise: null,
      depositMaxPaise: null,
      tenantProfile: null,
    });
    const m = scoreMatch(rentListing(), r, ctx)!;
    expect(m.score).toBe(59);
    expect(m.band).toBe('fair');
    expect(m.reasons.some((x) => x.code === 'thin_requirement')).toBe(true);
  });

  it('several misses drop to Good or Fair, never below 40', () => {
    const m = scoreMatch(
      rentListing({ microMarketId: 'osh', rentPaiseMonthly: 1_05_000 * L, furnishing: 'unfurnished', parkingCount: 0 }),
      tenant(),
      ctx,
    );
    if (m) {
      expect(['good', 'fair']).toContain(m.band);
      expect(m.score).toBeGreaterThanOrEqual(40);
    }
  });
});

describe('rankMatches', () => {
  it('sorts by score and is fast for 120 listings x 600 requirements', () => {
    const ids = ['lok', 'osh', 'ver', 'vdr', 'dn', 'gor', 'jog'];
    const ls: ListingFacts[] = Array.from({ length: 120 }, (_, i) =>
      rentListing({
        id: `l${i}`,
        microMarketId: ids[i % ids.length]!,
        bhk: 1 + (i % 3),
        rentPaiseMonthly: (60_000 + (i % 10) * 6000) * L,
        listingType: i % 4 === 0 ? 'resale' : 'rent',
        pricePaise: i % 4 === 0 ? (1.5 + (i % 5) * 0.5) * CR : null,
      }),
    );
    const rs: RequirementFacts[] = Array.from({ length: 600 }, (_, i) =>
      i % 3 === 0
        ? buyer({ id: `r${i}`, microMarketIds: [ids[i % ids.length]!], bhkMin: 1 + (i % 3), bhkMax: 1 + (i % 3) })
        : tenant({ id: `r${i}`, microMarketIds: [ids[i % ids.length]!], bhkMin: 1 + (i % 3), bhkMax: 2 + (i % 2) }),
    );
    const t0 = performance.now();
    let total = 0;
    for (const l of ls) {
      const out = rankMatches(
        rs.map((r) => [l, r] as [ListingFacts, RequirementFacts]),
        ctx,
      );
      total += out.length;
      for (let k = 1; k < out.length; k++) expect(out[k - 1]!.score).toBeGreaterThanOrEqual(out[k]!.score);
    }
    const ms = performance.now() - t0;
    expect(total).toBeGreaterThan(0);
    // 72,000 pairs well under 200 ms per entity: whole grid under 1 s
    expect(ms).toBeLessThan(1000);
  });
});
