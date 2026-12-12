import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseSpendCsv, parseDate, parsePlatform } from '@/modules/ad-spend/csv';
import { mockDailySpend } from '@/modules/ad-spend/mock-api';
import { channelOf, rollUp, weights, type LeadJourney } from '@/modules/attribution/models';
import { hashForGoogle, hashForMeta, normaliseEmail, toE164 } from '@/modules/audiences/hash';
import { approverFor, canDecide } from '@/modules/budgets/rules';
import { adsConsentAllowed, eventIdFor, platformsFor } from '@/modules/conversions/rules';
import { bucketOf, npsOf } from '@/modules/nps/score';
import { isReferralCode, referralCode, rewardState } from '@/modules/referrals/code';
import { buildMetaCapiPayload } from '@/integrations/ads/conversions';
import { mockMatched } from '@/integrations/meta-capi';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');

describe('identifier normalising and hashing', () => {
  it('normalises Indian numbers to E.164 and emails to lowercase', () => {
    expect(toE164('98200 12345')).toBe('+919820012345');
    expect(toE164('+91 98200-12345')).toBe('+919820012345');
    expect(toE164('09820012345')).toBe('+919820012345');
    expect(toE164('+44 7700 900123')).toBe('+447700900123');
    expect(toE164('12345')).toBeNull();
    expect(normaliseEmail('  Priya.Sample@Example.COM ')).toBe('priya.sample@example.com');
    expect(normaliseEmail('not an email')).toBeNull();
  });
  it('hashes for Meta without the plus and for Google with it', () => {
    const m = hashForMeta({ phone: '98200 12345', email: 'A@Example.com' });
    expect(m.ph).toBe(sha('919820012345'));
    expect(m.em).toBe(sha('a@example.com'));
    const g = hashForGoogle({ phone: '98200 12345', email: null });
    expect(g.hashedPhoneNumber).toBe(sha('+919820012345'));
    expect(g.hashedEmail).toBeUndefined();
    expect(JSON.stringify(m)).not.toContain('9820012345');
  });
  it('CAPI payload carries only hashes, the dedupe id and INR value', () => {
    const p = buildMetaCapiPayload({ eventName: 'SiteVisit', eventId: 'visit_done.abc', eventTime: new Date('2026-12-01T10:00:00Z'), phone: '+919820012345', email: 'x@example.com', valuePaise: 1_00_000_00 });
    const s = JSON.stringify(p);
    expect(s).not.toContain('9820012345');
    expect(s).not.toContain('x@example.com');
    expect(s).toContain('visit_done.abc');
    expect(s).toContain('"currency":"INR","value":100000');
  });
  it('mock match rate is deterministic', () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ ph: sha(String(i)) }));
    expect(mockMatched(rows)).toBe(mockMatched(rows));
    expect(mockMatched(rows)).toBeGreaterThan(40);
    expect(mockMatched(rows)).toBeLessThan(80);
  });
});

describe('conversion rules', () => {
  it('needs an ads or marketing opt-in, and any withdrawal wins', () => {
    expect(adsConsentAllowed({ adsMatching: 'granted' })).toBe(true);
    expect(adsConsentAllowed({ marketing: 'granted' })).toBe(true);
    expect(adsConsentAllowed({})).toBe(false);
    expect(adsConsentAllowed({ adsMatching: 'withdrawn', marketing: 'granted' })).toBe(false);
    expect(adsConsentAllowed({ adsMatching: 'granted', marketing: 'withdrawn' })).toBe(false);
    expect(adsConsentAllowed({ adsMatching: 'granted', doNotContact: true })).toBe(false);
  });
  it('sends to the platforms that brought the lead in', () => {
    expect(platformsFor([{ fbclid: 'x' }])).toEqual(['meta']);
    expect(platformsFor([{ utmSource: 'google', gclid: null }, { utmSource: 'instagram' }])).toEqual(['google', 'meta']);
    expect(platformsFor([], 'Meta lead ads')).toEqual(['meta']);
    expect(platformsFor([], 'Click-to-WhatsApp ads')).toEqual(['meta']);
    expect(platformsFor([{ utmSource: '99acres' }], 'Walk-in')).toEqual([]);
  });
  it('event ids are stable per record', () => {
    expect(eventIdFor('visit_done', 'v1')).toBe(eventIdFor('visit_done', 'v1'));
    expect(eventIdFor('visit_done', 'v1')).not.toBe(eventIdFor('booking_confirmed', 'v1'));
  });
});

describe('attribution models', () => {
  it('weights sum to 1 for every model', () => {
    for (const m of ['first_touch', 'last_touch', 'linear', 'position_based'] as const) {
      for (const n of [1, 2, 3, 5]) expect(weights(n, m).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    }
    expect(weights(3, 'first_touch')).toEqual([1, 0, 0]);
    expect(weights(3, 'last_touch')).toEqual([0, 0, 1]);
    expect(weights(4, 'position_based')).toEqual([0.4, 0.1, 0.1, 0.4]);
    expect(weights(2, 'position_based')).toEqual([0.5, 0.5]);
    expect(weights(0, 'linear')).toEqual([]);
  });
  it('classifies channels from UTM, click ids or the lead source', () => {
    expect(channelOf({ fbclid: 'a' })).toBe('meta');
    expect(channelOf({ utmSource: 'google', utmMedium: 'cpc' })).toBe('google');
    expect(channelOf({ sourceName: 'Meta lead ads' })).toBe('meta');
    expect(channelOf({ sourceName: '99acres' })).toBe('99acres');
    expect(channelOf({ sourceName: 'Walk-in' })).toBe('walk_in');
    expect(channelOf({ sourceName: 'Website' })).toBe('website');
  });
  it('rolls up credit and cost per lead, visit and closure', () => {
    const j: LeadJourney[] = [
      { touches: [{ channel: 'google', campaignId: 'g' }, { channel: 'meta', campaignId: 'm' }], visits: 1, bookings: 1, revenuePaise: 2_00_000_00 },
      { touches: [{ channel: 'meta', campaignId: 'm' }], visits: 1, bookings: 0, revenuePaise: 0 },
    ];
    const last = rollUp(j, 'last_touch', (t) => t.channel, { meta: 50_000_00, google: 10_000_00 });
    const meta = last.find((r) => r.key === 'meta')!;
    expect(meta.leads).toBe(2);
    expect(meta.costPerLeadPaise).toBe(25_000_00);
    expect(meta.costPerVisitPaise).toBe(25_000_00);
    expect(meta.costPerBookingPaise).toBe(50_000_00);
    expect(meta.roi).toBeCloseTo(3, 5);
    const google = last.find((r) => r.key === 'google')!;
    expect(google.leads).toBe(0);
    expect(google.costPerLeadPaise).toBeNull();
    const lin = rollUp(j, 'linear', (t) => t.channel, {});
    expect(lin.find((r) => r.key === 'google')!.leads).toBe(0.5);
    expect(lin.find((r) => r.key === 'meta')!.roi).toBeNull();
  });
});

describe('ad spend CSV', () => {
  it('reads Indian amounts, both date styles and platform names', () => {
    const r = parseSpendCsv('Date,Platform,Campaign,Amount spent,Impressions,Clicks\n2026-11-02,Facebook,lokhandwala-rentals-meta,"1,25,000.50",120000,1400\n03/11/2026,Google Ads,,2500,,\n04/11/2026,Radio,,100,,\n31/02/2026,meta,,10,,\n');
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ date: '2026-11-02', platform: 'meta', campaign: 'lokhandwala-rentals-meta', spendPaise: 1_25_000_50, impressions: 120000, clicks: 1400 });
    expect(r.rows[1]).toMatchObject({ date: '2026-11-03', platform: 'google', spendPaise: 2_500_00, impressions: null });
    expect(r.errors.map((e) => e.line)).toEqual([4, 5]);
  });
  it('rejects a file without the needed columns', () => {
    expect(parseSpendCsv('date,cost\n2026-01-01,5').errors[0]?.message).toMatch(/platform/);
  });
  it('helpers', () => {
    expect(parseDate('2026-13-01')).toBeNull();
    expect(parsePlatform('MagicBricks')).toBe('magicbricks');
    expect(parsePlatform('Instagram')).toBe('meta');
  });
  it('mock API spend is repeatable', () => {
    expect(mockDailySpend('meta', 'c', ['2026-11-01'])).toEqual(mockDailySpend('meta', 'c', ['2026-11-01']));
    expect(mockDailySpend('google', 'c', ['2026-11-01'])[0]!.spendPaise).toBeGreaterThan(0);
  });
});

describe('budgets, NPS and referrals', () => {
  it('routes budgets above ₹1 lakh to a director, never self-approval', () => {
    expect(approverFor(1_00_000_00)).toBe('manager');
    expect(approverFor(1_00_001_00)).toBe('director');
    expect(canDecide('sales_manager', false, 50_000_00).ok).toBe(true);
    expect(canDecide('sales_manager', false, 2_00_000_00).ok).toBe(false);
    expect(canDecide('director', true, 100_00).ok).toBe(false);
    expect(canDecide('agent', false, 100_00).ok).toBe(false);
  });
  it('NPS is promoters minus detractors', () => {
    expect(bucketOf(9)).toBe('promoter');
    expect(bucketOf(7)).toBe('passive');
    expect(bucketOf(6)).toBe('detractor');
    expect(npsOf([10, 9, 8, 6])).toMatchObject({ promoters: 2, passives: 1, detractors: 1, nps: 25 });
    expect(npsOf([]).nps).toBeNull();
  });
  it('referral codes', () => {
    const c = referralCode('Priya Sample', () => 0);
    expect(c).toBe('PRIYA-AAAA');
    expect(isReferralCode(c)).toBe(true);
    expect(isReferralCode('priya-aaaa')).toBe(false);
    expect(referralCode('  ', () => 1)).toMatch(/^FRIEND-/);
    expect(rewardState('none', true)).toBe('eligible');
    expect(rewardState('paid', true)).toBe('paid');
    expect(rewardState('none', false)).toBe('none');
  });
});
