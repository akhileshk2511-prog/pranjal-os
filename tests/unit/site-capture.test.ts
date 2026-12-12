// Lane S2 pure units: phone normalising, requirement inference, rate limiting, touches, lead cookie,
// listing facts and nearby distances.
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/realtime/server', () => ({ publish: vi.fn(), toastUser: vi.fn(), topics: {} }));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn() }));

import { inferRequirement } from '@/modules/leads/capture';
import { isIndianMobile, phoneKey, toE164 } from '@/modules/leads/capture-schema';
import { RateLimiter } from '@/modules/site/enquiry-rate-limit';
import { decodeConsent, decodeTouch, encodeConsent, encodeTouch, touchFromLocation } from '@/lib/tracking/touch';
import { signLeadId, verifyLeadCookie } from '@/lib/tracking/server';
import { emiFrom } from '@/components/site/listing/facts';
import { formatKm, haversineKm, nearbyLandmarks } from '@/components/site/listing/landmarks';

describe('phone normalising', () => {
  it.each([
    ['+91 90000 81234', '9000081234'],
    ['09000081234', '9000081234'],
    ['919000081234', '9000081234'],
    ['90000-81234', '9000081234'],
  ])('%s gives %s', (input, key) => {
    expect(phoneKey(input)).toBe(key);
    expect(toE164(input)).toBe(`+91${key}`);
  });
  it('rejects junk and non-mobile numbers', () => {
    expect(phoneKey('12345')).toBeNull();
    expect(isIndianMobile('5000081234')).toBe(false);
    expect(isIndianMobile('9000081234')).toBe(true);
    expect(isIndianMobile('+91 90000 81234')).toBe(true);
  });
});

describe('inferRequirement', () => {
  const base = {
    segment: 'residential' as const, propertyType: 'apartment' as const, bhk: 2, depositPaise: null, microMarketId: 'mm-1', projectId: null, furnishing: 'semi_furnished' as const,
  };
  it('sale listing gives a buy requirement with an 80 to 115% band rounded to the lakh', () => {
    const r = inferRequirement({ ...base, listingType: 'resale', pricePaise: 2_45_00_000_00, rentPaiseMonthly: null });
    expect(r.intent).toBe('buy');
    expect(r.budgetMinPaise).toBe(1_96_00_000_00);
    expect(r.budgetMaxPaise).toBe(2_82_00_000_00);
    expect(r.rentMaxPaise).toBeNull();
    expect(r.bhkMin).toBe(2);
    expect(r.microMarketIds).toEqual(['mm-1']);
    expect(r.furnishing).toEqual(['semi_furnished']);
  });
  it('rental listing gives rent max and deposit max at 115%', () => {
    const r = inferRequirement({ ...base, listingType: 'rent', pricePaise: null, rentPaiseMonthly: 85_000_00, depositPaise: 3_00_000_00 });
    expect(r.intent).toBe('rent');
    expect(r.rentMaxPaise).toBe(98_000_00);
    expect(r.depositMaxPaise).toBe(3_45_000_00);
    expect(r.budgetMinPaise).toBeNull();
  });
  it('explicit intent wins and no listing gives an empty buy requirement', () => {
    expect(inferRequirement(null).intent).toBe('buy');
    expect(inferRequirement(null, 'sell').intent).toBe('sell');
  });
});

describe('RateLimiter', () => {
  it('allows up to the limit within the window, then resets', async () => {
    process.env.RATE_LIMIT_STORE = 'memory';
    const rl = new RateLimiter({ name: 'test-capture', limit: 3, windowMs: 1000 });
    expect([await rl.take('a', 0), await rl.take('a', 10), await rl.take('a', 20), await rl.take('a', 30)]).toEqual([true, true, true, false]);
    expect(await rl.take('b', 30)).toBe(true);
    expect(await rl.take('a', 1011)).toBe(true);
  });
});

describe('touches and consent', () => {
  it('reads UTM params and click ids', () => {
    const t = touchFromLocation('https://x.test/property/a?utm_source=google&utm_campaign=test&gclid=abc', '');
    expect(t).toMatchObject({ utmSource: 'google', utmCampaign: 'test', gclid: 'abc' });
    expect(decodeTouch(encodeTouch(t!))).toMatchObject({ utmSource: 'google', utmCampaign: 'test' });
  });
  it('infers organic search from an external referrer and ignores internal ones', () => {
    expect(touchFromLocation('https://x.test/', 'https://www.google.com/')).toMatchObject({ utmSource: 'google.com', utmMedium: 'organic' });
    expect(touchFromLocation('https://x.test/a', 'https://x.test/b')).toBeNull();
  });
  it('decodes garbage safely and round-trips consent', () => {
    expect(decodeTouch('%%%not-json')).toBeUndefined();
    expect(decodeConsent(encodeConsent({ analytics: true, marketing: false, version: '1' }))).toEqual({ analytics: true, marketing: false, version: '1' });
    expect(decodeConsent('nonsense')).toBeNull();
  });
});

describe('lead cookie', () => {
  it('verifies its own signature and rejects tampering', () => {
    const id = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const signed = signLeadId(id);
    expect(verifyLeadCookie(signed)).toBe(id);
    expect(verifyLeadCookie(signed.replace(id, '00000000-0000-4000-8000-000000000000'))).toBeNull();
    expect(verifyLeadCookie(undefined)).toBeNull();
  });
});

describe('listing page helpers', () => {
  it('EMI from: 80% loan, 20 years at 8.5%, rounded to 100', () => {
    expect(emiFrom(1_00_00_000_00)).toBe(69_400);
    expect(emiFrom(null)).toBeNull();
  });
  it('nearby landmarks are sorted and formatted', () => {
    const near = nearbyLandmarks(19.1314, 72.8255, 3);
    expect(near[0]!.name).toBe('Kokilaben Hospital');
    expect(near.map((n) => n.km)).toEqual([...near.map((n) => n.km)].sort((a, b) => a - b));
    expect(haversineKm(19.0544, 72.8406, 19.1197, 72.8464)).toBeGreaterThan(7);
    expect(formatKm(0.42)).toBe('400 m');
    expect(formatKm(3.26)).toBe('3.3 km');
  });
});
