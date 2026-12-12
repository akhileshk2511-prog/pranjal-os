// M15 lane B pure logic: plain-language search and report parsing, briefing text, price maths.
import { describe, expect, it } from 'vitest';
import { composeBriefing, briefingText } from '@/modules/ai/briefing/compose';
import { describeNlQuery, parseNlQuery } from '@/modules/ai/nl-search/parse';
import { nlQuerySchema } from '@/modules/ai/nl-search/schema';
import { parseNlReport } from '@/modules/ai/nl-reports/parse';
import { toDefinition } from '@/modules/ai/nl-reports/service';
import { quantile, roundQuote, suggestPrice, type Comparable } from '@/modules/ai/pricing/compute';
import { vi } from 'vitest';

vi.mock('server-only', () => ({}));

const areas = [
  { id: '00000000-0000-7000-8000-000000000001', name: 'Lokhandwala', slug: 'lokhandwala' },
  { id: '00000000-0000-7000-8000-000000000002', name: 'Andheri West', slug: 'andheri-west' },
  { id: '00000000-0000-7000-8000-000000000003', name: 'Four Bungalows', slug: 'four-bungalows' },
];

describe('plain-language search parser', () => {
  it('reads a rental search with bhk, area, budget and furnishing', () => {
    const q = parseNlQuery('2 bhk on rent in Lokhandwala under 80k, furnished', areas);
    expect(q.target).toBe('listings');
    expect(q.listingTypes).toEqual(['rent']);
    expect(q.bhk).toEqual([2]);
    expect(q.areas).toEqual(['Lokhandwala']);
    expect(q.maxRupees).toBe(80_000);
    expect(q.furnishing).toEqual(['fully_furnished']);
    expect(q.keywords).toBeNull();
    expect(nlQuerySchema.safeParse(q).success).toBe(true);
  });

  it('reads crore ranges and aliases', () => {
    const q = parseNlQuery('resale flats in 4 bungalows between 2 and 3.5 cr', areas);
    expect(q.listingTypes).toEqual(['resale']);
    expect(q.propertyTypes).toEqual(['apartment']);
    expect(q.areas).toEqual(['Four Bungalows']);
    expect(q.minRupees).toBe(2_00_00_000);
    expect(q.maxRupees).toBe(3_50_00_000);
  });

  it('turns lead questions into lead filters and keeps days apart from money', () => {
    const q = parseNlQuery('my hot rent leads with no activity for 7 days', areas);
    expect(q.target).toBe('leads');
    expect(q.temperature).toEqual(['hot']);
    expect(q.intent).toEqual(['rent']);
    expect(q.mine).toBe(true);
    expect(q.quietForDays).toBe(7);
    expect(q.maxRupees).toBeNull();
  });

  it('leaves a building name as keywords and describes chips in plain words', () => {
    const q = parseNlQuery('3 bhk in Sunshine Heights Andheri around 2 cr', areas);
    expect(q.keywords).toContain('sunshine heights');
    expect(q.minRupees).toBe(1_80_00_000);
    expect(q.maxRupees).toBe(2_20_00_000);
    const labels = describeNlQuery(q).map((c) => c.label);
    expect(labels).toContain('3 BHK');
    expect(labels).toContain('Andheri West');
    expect(labels.join(' ')).not.toMatch(/[–—]/);
  });
});

describe('plain-language report parser', () => {
  it('maps a lead question onto the custom report whitelist', () => {
    const d = parseNlReport('leads by source this month with conversion');
    expect(d.object).toBe('leads');
    expect(d.groupBy).toEqual(['source']);
    expect(d.measures).toEqual(['count', 'conversion']);
    expect(d.preset).toBe('mtd');
    expect(toDefinition(d)).not.toBeNull();
  });

  it('picks other entities, a filter and a line chart over time', () => {
    const v = parseNlReport('site visits by agent last month');
    expect(v.object).toBe('visits');
    expect(v.groupBy).toEqual(['agent']);
    expect(v.preset).toBe('last_month');
    const h = parseNlReport('hot leads by month');
    expect(h.filters).toEqual([{ field: 'temperature', value: 'Hot' }]);
    expect(h.chart).toBe('line');
    expect(toDefinition(h)).not.toBeNull();
    const c = parseNlReport('how many calls connected per agent this week');
    expect(c.object).toBe('calls');
    expect(c.measures).toContain('connected');
    expect(c.preset).toBe('7d');
  });
});

describe('daily briefing text', () => {
  it('leads with what matters and picks one focus', () => {
    const b = composeBriefing({
      firstName: 'Asha', visitsToday: [{ code: 'V-1', time: '11:00 AM', lead: 'Rohan' }], tasksDueToday: 3, tasksOverdue: 2, newLeads: 1,
      hotQuiet: [{ code: 'L-1', name: 'Meera', days: 5 }], renewalsSoon: [{ code: 'LS-1', days: 12 }], slaBreaches: 0,
    });
    expect(b.points).toHaveLength(5);
    expect(b.focus).toBe('Clear the overdue tasks before noon.');
    expect(briefingText(b)).toContain('1 site visit today: 11:00 AM with Rohan.');
    expect(briefingText(b)).not.toMatch(/[–—]/);
  });

  it('says so when the day is clear', () => {
    const b = composeBriefing({ firstName: 'Asha', visitsToday: [], tasksDueToday: 0, tasksOverdue: 0, newLeads: 0, hotQuiet: [], renewalsSoon: [], slaBreaches: 0 });
    expect(b.points).toEqual([]);
    expect(b.headline).toContain('nothing urgent');
  });
});

describe('price suggestion maths', () => {
  const comp = (code: string, carpet: number, rupees: number, extra: Partial<Comparable> = {}): Comparable => ({ code, bhk: 2, carpetSqft: carpet, amountPaise: rupees * 100, status: 'available', sameBuilding: false, sameArea: true, ...extra });

  it('quantiles and quoting', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(roundQuote(81_234 * 100, true)).toBe(81_000 * 100);
    expect(roundQuote(2_43_21_000 * 100, false)).toBe(2_43_00_000 * 100);
  });

  it('suggests from the middle rate per sq ft with a range and reasons', () => {
    const s = suggestPrice(
      { code: 'L-1', monthly: true, carpetSqft: 800, bhk: 2, currentPaise: 1_00_000 * 100, areaName: 'Lokhandwala' },
      [comp('A', 750, 75_000), comp('B', 800, 80_000), comp('C', 850, 85_000), comp('D', 900, 90_000), comp('E', 700, 70_000, { sameBuilding: true })],
    )!;
    expect(s.ratePerSqftPaise).toBe(100 * 100);
    expect(s.suggestedPaise).toBe(80_000 * 100);
    expect(s.confidence).toBe('high');
    expect(s.gapPercent).toBe(25);
    expect(s.reasons.join(' ')).toContain('above the middle');
  });

  it('needs at least two comparables', () => {
    expect(suggestPrice({ code: 'L-1', monthly: false, carpetSqft: 800, bhk: 2, currentPaise: null, areaName: null }, [comp('A', 800, 2_00_00_000)])).toBeNull();
  });
});
