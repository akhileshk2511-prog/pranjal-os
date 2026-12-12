// Campaign helpers: UTM builder, campaign codes, tracking email format and resolver normalisers.
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { normaliseEmail, normaliseKeyword, normaliseNumber } from '@/modules/campaigns/resolve';
import { overviewSchema, shortCodeSchema } from '@/modules/campaigns/schema';
import { buildTaggedUrl, campaignCodeFrom, presetLinks, trackingEmailFor, UTM_PRESETS, utmValue } from '@/modules/campaigns/utm';
import { EMBED_SCRIPT } from '@/modules/campaigns/embed-script';

describe('UTM builder', () => {
  it('normalises values', () => {
    expect(utmValue('  Paid Social ')).toBe('paid_social');
    expect(utmValue('Diwali/2026 & more')).toBe('diwali2026_more');
  });

  it('tags a URL, replacing existing utm params and keeping others and the hash', () => {
    const url = buildTaggedUrl('https://www.example.com/rent?bhk=2&utm_source=old#top', { source: 'facebook', medium: 'paid_social', campaign: 'lokhandwala-rentals-meta', content: 'Video A' });
    const u = new URL(url);
    expect(u.searchParams.get('bhk')).toBe('2');
    expect(u.searchParams.get('utm_source')).toBe('facebook');
    expect(u.searchParams.get('utm_medium')).toBe('paid_social');
    expect(u.searchParams.get('utm_campaign')).toBe('lokhandwala-rentals-meta');
    expect(u.searchParams.get('utm_content')).toBe('video_a');
    expect(u.searchParams.has('utm_term')).toBe(false);
    expect(u.hash).toBe('#top');
  });

  it('builds one link per preset, all carrying the campaign code', () => {
    const links = presetLinks('https://www.example.com/', 'skyline-hoarding');
    expect(links).toHaveLength(UTM_PRESETS.length);
    for (const l of links) expect(new URL(l.url).searchParams.get('utm_campaign')).toBe('skyline-hoarding');
  });

  it('rejects a relative base URL', () => {
    expect(() => buildTaggedUrl('/rent', { source: 'a', medium: 'b', campaign: 'c' })).toThrow();
  });
});

describe('campaign codes and tracking addresses', () => {
  it('derives a code from a name', () => {
    expect(campaignCodeFrom('Lokhandwala rentals Meta')).toBe('lokhandwala-rentals-meta');
    expect(campaignCodeFrom('  Diwali Open House, 2026!  ')).toBe('diwali-open-house-2026');
    expect(campaignCodeFrom('x'.repeat(80))).toHaveLength(48);
  });

  it('formats the tracking email', () => {
    expect(trackingEmailFor('skyline-hoarding')).toBe('leads+skyline-hoarding@inbound.local');
    expect(trackingEmailFor('abc', 'in.example.com')).toBe('leads+abc@in.example.com');
  });

  it('validates the overview', () => {
    expect(overviewSchema.safeParse({ name: 'Skyline', kind: 'project' }).success).toBe(false);
    expect(overviewSchema.safeParse({ name: 'Lokhandwala', kind: 'umbrella', microMarketIds: [] }).success).toBe(false);
    const ok = overviewSchema.safeParse({ name: 'Brand push', kind: 'brand', code: 'Brand-Push', budgetRupees: '150000', startDate: '2026-12-01', endDate: '2026-12-31' });
    expect(ok.success && ok.data.code).toBe('brand-push');
    expect(ok.success && ok.data.budgetRupees).toBe(150000);
    expect(overviewSchema.safeParse({ name: 'Brand push', kind: 'brand', startDate: '2026-12-31', endDate: '2026-12-01' }).success).toBe(false);
  });

  it('validates SMS keywords', () => {
    const r = shortCodeSchema.safeParse({ campaignId: '01a2674c-729f-71c5-88df-c2ef3048172c', keyword: 'skyline' });
    expect(r.success && r.data).toMatchObject({ shortCode: '56161', keyword: 'SKYLINE' });
    expect(shortCodeSchema.safeParse({ campaignId: '01a2674c-729f-71c5-88df-c2ef3048172c', keyword: 'no-dashes!' }).success).toBe(false);
  });
});

describe('resolver normalisers', () => {
  it('normalises numbers, emails and keywords', () => {
    expect(normaliseNumber('+91 22 6900 0001')).toBe(normaliseNumber('02269000001'));
    expect(normaliseEmail(' Leads+Skyline@Inbound.Local ')).toBe('leads+skyline@inbound.local');
    expect(normaliseKeyword('  skyline   2bhk ')).toBe(normaliseKeyword('SKYLINE 2BHK'));
  });
});

describe('embed snippet', () => {
  it('is plain JS with no em or en dashes and posts to the forms endpoint', () => {
    expect(() => new Function(EMBED_SCRIPT)).not.toThrow();
    expect(EMBED_SCRIPT).toContain('/api/v1/forms/');
    expect(EMBED_SCRIPT).toContain('company_website');
    expect(/[–—]/.test(EMBED_SCRIPT)).toBe(false);
  });
});
