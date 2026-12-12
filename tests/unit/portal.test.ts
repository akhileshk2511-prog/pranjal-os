// M13 lane A, pure: portal session token, next-path guard, owner masking and the weekly report text.
import { describe, expect, it } from 'vitest';
import { portalHome, safePortalNext, signPortalToken, verifyPortalToken } from '@/modules/portal/auth/token';
import { isoWeek, listingPrice, maskName, weeklyReportText } from '@/modules/portal/owner/format';

const KEY = 'test-secret-key-0123456789';
const U = '01a26829-86ec-7916-9ffd-3cc608117b73';
const O = '01a26829-86ec-7916-9ffd-3cc608117b74';

describe('portal token', () => {
  it('round trips and expires', () => {
    const now = Date.UTC(2026, 11, 12);
    const t = signPortalToken({ u: U, o: O, p: '+919000010047' }, now, 30, KEY);
    expect(verifyPortalToken(t.value, now + 1000, KEY)).toMatchObject({ u: U, o: O, p: '+919000010047' });
    expect(verifyPortalToken(t.value, now + 31 * 86_400_000, KEY)).toBeNull();
    expect(t.expiresAt.getTime()).toBe(now + 30 * 86_400_000);
  });
  it('rejects tampering, another key and junk', () => {
    const t = signPortalToken({ u: U, o: O, p: '+919000010047' }, Date.now(), 30, KEY).value;
    const [body, sig] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ u: U, o: O, p: '+919000000001', e: 9_999_999_999 })).toString('base64url');
    expect(verifyPortalToken(`${forged}.${sig}`, Date.now(), KEY)).toBeNull();
    expect(verifyPortalToken(`${body}.${sig}x`, Date.now(), KEY)).toBeNull();
    expect(verifyPortalToken(t, Date.now(), 'another-secret-key-000000')).toBeNull();
    for (const junk of [undefined, null, '', 'abc', '.', 'a.b', 'x'.repeat(2000)]) expect(verifyPortalToken(junk, Date.now(), KEY)).toBeNull();
  });
  it('rejects a payload with a bad id even when signed', () => {
    const t = signPortalToken({ u: 'not-a-uuid', o: O, p: '+91' }, Date.now(), 30, KEY).value;
    expect(verifyPortalToken(t, Date.now(), KEY)).toBeNull();
  });
});

describe('portal paths', () => {
  it('sends each kind home', () => {
    expect(portalHome('owner')).toBe('/portal/owner');
    expect(portalHome('tenant')).toBe('/portal/tenant');
    expect(portalHome('buyer')).toBe('/portal/tenant');
    expect(portalHome('partner')).toBe('/portal/partner');
  });
  it('only allows portal paths as next', () => {
    expect(safePortalNext('/portal/owner/lease')).toBe('/portal/owner/lease');
    for (const bad of ['/app', 'https://evil.example', '//evil.example/portal/', '/portal/login', '/portal/\\evil', null, undefined, '']) expect(safePortalNext(bad)).toBeNull();
  });
});

describe('owner portal formatting', () => {
  it('masks prospect names', () => {
    expect(maskName('Rahul Sharma')).toBe('Rahul S.');
    expect(maskName('  Ishita  Kumar  Demotenant ')).toBe('Ishita D.');
    expect(maskName('Sana')).toBe('Sana');
    expect(maskName('')).toBe('A client');
    expect(maskName(null)).toBe('A client');
  });
  it('prices rentals per month and sales in full', () => {
    expect(listingPrice({ listingType: 'rent', pricePaise: null, rentPaiseMonthly: 85_000_00 })).toMatch(/month/);
    expect(listingPrice({ listingType: 'resale', pricePaise: 2_50_00_000_00, rentPaiseMonthly: null })).toContain('2,50,00,000');
    expect(listingPrice({ listingType: 'resale', pricePaise: null, rentPaiseMonthly: null })).toBe('Price on request');
  });
  it('labels ISO weeks in IST', () => {
    // Sunday 23:00 IST is still the previous week; Monday 00:30 IST starts a new one.
    expect(isoWeek(new Date('2026-12-13T17:29:00Z'))).toBe('2026-W50');
    expect(isoWeek(new Date('2026-12-13T19:00:00Z'))).toBe('2026-W51');
    expect(isoWeek(new Date('2027-01-01T06:00:00Z'))).toBe('2026-W53');
  });
  it('writes the weekly report without em dashes and with every listing', () => {
    const text = weeklyReportText({
      firstName: 'Farhan', orgName: 'Pranjal Properties', portalUrl: 'http://localhost:3000/portal/owner',
      stats: [
        { code: 'PP-R-1042', title: '2 BHK in Lokhandwala', views: 1234, enquiries: 3, visits: 1, shares: 2 },
        { code: 'PP-S-1043', title: '3 BHK in Versova', views: 10, enquiries: 0, visits: 0, shares: 0 },
      ],
    });
    expect(text).toContain('Hi Farhan');
    expect(text).toContain('PP-R-1042');
    expect(text).toContain('1,234 views');
    expect(text).toContain('/portal/owner');
    expect(text).not.toMatch(/[–—]/);
    expect(text).not.toContain('quiet week');
    const quiet = weeklyReportText({ firstName: 'A', orgName: 'X', portalUrl: 'u', stats: [{ code: 'C', title: 'T', views: 0, enquiries: 0, visits: 0, shares: 0 }] });
    expect(quiet).toContain('quiet week');
  });
});
