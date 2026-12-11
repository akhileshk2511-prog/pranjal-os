import { describe, expect, it } from 'vitest';
import { BOARD_COLUMNS, canTransition, LISTING_STATUSES, statusFitsType, STATUS_TRANSITIONS } from '@/modules/listings/constants';
import {
  codeLetter, deriveAreas, formatCode, generateTitle, listingSlug, parseCodeNumber, photoReadiness, pricePerSqftPaise, segmentFor, slugify,
} from '@/modules/listings/service';
import { createListingInput, updateListingInput } from '@/modules/listings/schema';

describe('status machine', () => {
  it('lets drafts go live or off market only', () => {
    expect(canTransition('draft', 'available')).toBe(true);
    expect(canTransition('draft', 'off_market')).toBe(true);
    expect(canTransition('draft', 'sold')).toBe(false);
    expect(canTransition('draft', 'rented')).toBe(false);
  });
  it('allows the common deal path', () => {
    expect(canTransition('available', 'on_hold')).toBe(true);
    expect(canTransition('on_hold', 'under_offer')).toBe(true);
    expect(canTransition('under_offer', 'rented')).toBe(true);
    expect(canTransition('rented', 'available')).toBe(true);
  });
  it('blocks closed listings from jumping back into negotiation', () => {
    expect(canTransition('sold', 'under_offer')).toBe(false);
    expect(canTransition('rented', 'on_hold')).toBe(false);
    expect(canTransition('expired', 'draft')).toBe(false);
  });
  it('treats staying put as allowed and every target as a real status', () => {
    for (const s of LISTING_STATUSES) {
      expect(canTransition(s, s)).toBe(true);
      for (const t of STATUS_TRANSITIONS[s]) expect(LISTING_STATUSES).toContain(t);
    }
    expect([...BOARD_COLUMNS].sort()).toEqual([...LISTING_STATUSES].sort());
  });
  it('closes rentals as rented and sales as sold', () => {
    expect(statusFitsType('rented', 'rent')).toBe(true);
    expect(statusFitsType('rented', 'lease')).toBe(true);
    expect(statusFitsType('sold', 'rent')).toBe(false);
    expect(statusFitsType('sold', 'resale')).toBe(true);
    expect(statusFitsType('rented', 'resale')).toBe(false);
    expect(statusFitsType('available', 'rent')).toBe(true);
  });
});

describe('area conversions', () => {
  it('derives built-up and super built-up from carpet', () => {
    expect(deriveAreas({ carpet: 650 })).toEqual({ carpet: 650, builtUp: 780, superBuiltUp: 1014, derived: ['builtUp', 'superBuiltUp'] });
  });
  it('derives carpet back from built-up', () => {
    const a = deriveAreas({ builtUp: 780 });
    expect(a.carpet).toBe(650);
    expect(a.superBuiltUp).toBe(1014);
    expect(a.derived).toEqual(['carpet', 'superBuiltUp']);
  });
  it('derives from super built-up alone', () => {
    const a = deriveAreas({ superBuiltUp: 1014 });
    expect(a.builtUp).toBe(780);
    expect(a.carpet).toBe(650);
  });
  it('never overwrites typed values', () => {
    expect(deriveAreas({ carpet: 600, builtUp: 700, superBuiltUp: 1000 })).toEqual({ carpet: 600, builtUp: 700, superBuiltUp: 1000, derived: [] });
    expect(deriveAreas({ carpet: 600, superBuiltUp: 1000 }).superBuiltUp).toBe(1000);
  });
  it('honours custom loading', () => {
    expect(deriveAreas({ carpet: 1000 }, { builtUpOverCarpet: 0.1, superOverBuiltUp: 0.25 })).toMatchObject({ builtUp: 1100, superBuiltUp: 1375 });
  });
  it('returns nulls when nothing is known', () => {
    expect(deriveAreas({})).toEqual({ carpet: null, builtUp: null, superBuiltUp: null, derived: [] });
  });
});

describe('money and codes', () => {
  it('computes rate per sq ft of carpet in paise', () => {
    // 2.5 Cr over 1,000 sq ft = 25,000 per sq ft
    expect(pricePerSqftPaise({ type: 'resale', pricePaise: 2_50_00_000_00, carpetSqft: 1000 })).toBe(25_000_00);
    expect(pricePerSqftPaise({ type: 'rent', rentPaise: 85_000_00, carpetSqft: 650 })).toBe(Math.round(85_000_00 / 650));
    expect(pricePerSqftPaise({ type: 'resale', pricePaise: null, carpetSqft: 1000 })).toBeNull();
    expect(pricePerSqftPaise({ type: 'resale', pricePaise: 100, carpetSqft: 0 })).toBeNull();
  });
  it('picks code letters by purpose and segment', () => {
    expect(codeLetter('rent', 'residential')).toBe('R');
    expect(codeLetter('rent', 'commercial')).toBe('L');
    expect(codeLetter('lease', 'commercial')).toBe('L');
    expect(codeLetter('resale', 'residential')).toBe('S');
    expect(codeLetter('resale', 'commercial')).toBe('C');
    expect(codeLetter('new_project', 'residential')).toBe('N');
    expect(formatCode('R', 1042)).toBe('PP-R-1042');
    expect(parseCodeNumber('PP-R-1042')).toBe(1042);
    expect(parseCodeNumber('nope')).toBeNull();
  });
  it('classifies segments', () => {
    expect(segmentFor('apartment')).toBe('residential');
    expect(segmentFor('office')).toBe('commercial');
    expect(segmentFor('shop')).toBe('commercial');
  });
});

describe('title and slug generator', () => {
  it('writes residential titles', () => {
    expect(generateTitle({ type: 'rent', propertyType: 'apartment', bhk: 2, microMarket: 'Lokhandwala', parentArea: 'Andheri West' })).toBe(
      '2 BHK Flat for Rent in Lokhandwala, Andheri West',
    );
    expect(generateTitle({ type: 'resale', propertyType: 'apartment', bhk: 3, microMarket: 'Andheri West', parentArea: 'Andheri West' })).toBe(
      '3 BHK Flat for Sale in Andheri West',
    );
  });
  it('writes commercial titles with Indian grouped sizes', () => {
    expect(generateTitle({ type: 'lease', propertyType: 'office', carpetSqft: 1250, microMarket: 'Veera Desai Road', parentArea: 'Andheri West' })).toBe(
      '1,250 sq ft Office for Lease in Veera Desai Road, Andheri West',
    );
  });
  it('degrades gracefully with missing facts', () => {
    expect(generateTitle({ type: 'rent', propertyType: 'apartment' })).toBe('Flat for Rent');
  });
  it('builds stable slugs with the code', () => {
    expect(slugify('2 BHK Flat for Rent in Lokhandwala, Andheri West')).toBe('2-bhk-flat-for-rent-in-lokhandwala-andheri-west');
    expect(listingSlug('2 BHK Flat for Rent in Lokhandwala', 'PP-R-1042')).toBe('2-bhk-flat-for-rent-in-lokhandwala-pp-r-1042');
    expect(slugify('Café & Co.')).toBe('cafe-and-co');
  });
});

describe('photo readiness', () => {
  const photo = (roomTag: string | null, isCover = false) => ({ role: 'photo', roomTag, isCover });
  it('needs six photos, a cover and a living room shot', () => {
    const few = photoReadiness([photo('living', true), photo('kitchen')], 'residential');
    expect(few.ready).toBe(false);
    expect(few.items.minPhotos).toBe(false);
    const full = photoReadiness(
      [photo('living', true), photo('kitchen'), photo('bedroom_1'), photo('bathroom'), photo('balcony'), photo('view')],
      'residential',
    );
    expect(full.ready).toBe(true);
    expect(full.items.bedroom).toBe(true);
    expect(full.items.floorPlan).toBe(false);
  });
  it('does not ask offices for kitchens or bedrooms', () => {
    const r = photoReadiness([photo('living')], 'commercial');
    expect(r.items.kitchen).toBe(true);
    expect(r.items.bedroom).toBe(true);
    expect(r.items.cover).toBe(false);
  });
});

describe('listing input validation', () => {
  const base = { listingType: 'rent' as const, propertyType: 'apartment' as const, microMarketId: '00000000-0000-4000-8000-000000000001' };
  it('accepts a bare draft', () => {
    expect(createListingInput.safeParse({ ...base, status: 'draft' }).success).toBe(true);
  });
  it('requires rent and area before going live', () => {
    const r = createListingInput.safeParse({ ...base, status: 'available' });
    expect(r.success).toBe(false);
  });
  it('rejects discriminatory public copy', () => {
    const r = createListingInput.safeParse({ ...base, status: 'draft', description: 'Spacious flat. Jain families only.' });
    expect(r.success).toBe(false);
    const u = updateListingInput.safeParse({ id: base.microMarketId, patch: { title: 'Veg only 2 BHK' } });
    expect(u.success).toBe(false);
  });
  it('keeps money as integer paise', () => {
    expect(createListingInput.safeParse({ ...base, status: 'draft', rentPaiseMonthly: 85_000.5 }).success).toBe(false);
  });
});
