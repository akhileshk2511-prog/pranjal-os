// Lead scoring (M4 C2): rules, thresholds from org settings, explanations.
import { describe, expect, it } from 'vitest';
import { computeScore, DEFAULT_THRESHOLDS, temperatureFor, thresholdsFromSettings, type ScoreInputs } from '@/modules/scoring/service';

const base: ScoreInputs = {
  sourceQuality: 50,
  matches: { strong: 0, good: 0, fair: 0 },
  activities14d: 0,
  inbound14d: 0,
  daysSinceLastActivity: null,
  visitsCount: 0,
  contacted: false,
  status: 'new',
};

const pts = (r: ReturnType<typeof computeScore>, f: string) => r.factors.find((x) => x.factor === f)?.points;

describe('computeScore', () => {
  it('a brand new lead from an average source is cold with only source points', () => {
    const r = computeScore(base);
    expect(r.score).toBe(10);
    expect(r.temperature).toBe('cold');
    expect(r.factors.map((f) => f.factor)).toEqual(['source', 'fit', 'engagement', 'recency', 'visits', 'response']);
    expect(r.factors.every((f) => f.reason.length > 0)).toBe(true);
  });

  it('a fully engaged lead with strong matches and a revisit is hot and capped at 100', () => {
    const r = computeScore({
      ...base,
      sourceQuality: 100,
      matches: { strong: 5, good: 2, fair: 1 },
      activities14d: 12,
      inbound14d: 3,
      daysSinceLastActivity: 0.2,
      visitsCount: 2,
      contacted: true,
      status: 'open',
    });
    expect(r.score).toBe(100);
    expect(r.temperature).toBe('hot');
    expect(pts(r, 'engagement')).toBe(20);
  });

  it('scores budget fit by match band', () => {
    expect(pts(computeScore({ ...base, matches: { strong: 3, good: 0, fair: 0 } }), 'fit')).toBe(20);
    expect(pts(computeScore({ ...base, matches: { strong: 1, good: 0, fair: 0 } }), 'fit')).toBe(15);
    expect(pts(computeScore({ ...base, matches: { strong: 0, good: 4, fair: 0 } }), 'fit')).toBe(10);
    expect(pts(computeScore({ ...base, matches: { strong: 0, good: 0, fair: 9 } }), 'fit')).toBe(5);
  });

  it('decays recency over 14 days', () => {
    const rec = (d: number | null) => pts(computeScore({ ...base, daysSinceLastActivity: d }), 'recency');
    expect([rec(0.5), rec(2), rec(5), rec(10), rec(20), rec(null)]).toEqual([15, 12, 8, 4, 0, 0]);
  });

  it('rewards visits and responses', () => {
    expect(pts(computeScore({ ...base, visitsCount: 1 }), 'visits')).toBe(10);
    expect(pts(computeScore({ ...base, visitsCount: 3 }), 'visits')).toBe(15);
    expect(pts(computeScore({ ...base, contacted: true }), 'response')).toBe(5);
    expect(pts(computeScore({ ...base, contacted: true, inbound14d: 1 }), 'response')).toBe(10);
  });

  it('forces lost, junk and dormant leads to 0 with an explanation', () => {
    for (const status of ['lost', 'junk', 'dormant'] as const) {
      const r = computeScore({ ...base, sourceQuality: 100, activities14d: 5, status });
      expect(r.score).toBe(0);
      expect(r.temperature).toBe('cold');
      expect(r.factors.at(-1)).toMatchObject({ factor: 'status', reason: `Lead is ${status}` });
    }
  });

  it('applies custom thresholds', () => {
    const inputs = { ...base, sourceQuality: 100, activities14d: 4, daysSinceLastActivity: 1 }; // 20 + 12 + 15 = 47
    expect(computeScore(inputs).score).toBe(47);
    expect(computeScore(inputs).temperature).toBe('warm');
    expect(computeScore(inputs, { hot: 45, warm: 20 }).temperature).toBe('hot');
    expect(computeScore(inputs, { hot: 90, warm: 60 }).temperature).toBe('cold');
  });
});

describe('thresholds', () => {
  it('maps scores to temperatures at the boundaries', () => {
    expect(temperatureFor(70)).toBe('hot');
    expect(temperatureFor(69)).toBe('warm');
    expect(temperatureFor(40)).toBe('warm');
    expect(temperatureFor(39)).toBe('cold');
  });

  it('reads org settings and falls back on missing or invalid values', () => {
    expect(thresholdsFromSettings({ scoring: { hot: 80, warm: 50 } })).toEqual({ hot: 80, warm: 50 });
    expect(thresholdsFromSettings({ scoring: { hot: 80 } })).toEqual({ hot: 80, warm: 40 });
    expect(thresholdsFromSettings({})).toEqual(DEFAULT_THRESHOLDS);
    expect(thresholdsFromSettings(null)).toEqual(DEFAULT_THRESHOLDS);
    expect(thresholdsFromSettings({ scoring: { hot: 30, warm: 50 } })).toEqual(DEFAULT_THRESHOLDS);
    expect(thresholdsFromSettings({ scoring: { hot: '80', warm: 50 } })).toEqual({ hot: 70, warm: 50 });
  });
});
