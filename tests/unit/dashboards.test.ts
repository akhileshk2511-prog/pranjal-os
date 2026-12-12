// M14 lane C: pure parts of the dashboard framework (periods, maths, formats, catalogue).
import { describe, expect, it } from 'vitest';
import { DASHBOARDS, DASHBOARD_KEYS, TILES, canSwitchDashboards, defaultDashboardFor } from '@/modules/dashboards/catalog';
import { changeTone, formatChange, formatDuration, formatTileValue } from '@/modules/dashboards/format';
import { bucket, change, indexFacts, ratio, ratioSeries, series, total } from '@/modules/dashboards/metrics';
import { addDays, daysBetween, eachDay, fyStart, istDate, periodRange, previousLabel } from '@/modules/dashboards/period';
import { ROLLUP_METRICS } from '@/modules/rollups/metrics';

describe('periods (IST)', () => {
  it('uses the Indian date, not UTC', () => {
    // 20:00 UTC on 11 Dec is 01:30 on 12 Dec in India.
    expect(istDate(new Date('2026-12-11T20:00:00Z'))).toBe('2026-12-12');
    expect(istDate(new Date('2026-12-11T18:00:00Z'))).toBe('2026-12-11');
  });
  it('builds ranges and the previous range of the same length', () => {
    const now = new Date('2026-12-12T06:00:00Z');
    const p = periodRange('30d', now);
    expect(p).toMatchObject({ from: '2026-11-13', to: '2026-12-12', days: 30 });
    expect(p.previous).toEqual({ from: '2026-10-14', to: '2026-11-12' });
    expect(periodRange('today', now).previous).toEqual({ from: '2026-12-11', to: '2026-12-11' });
    expect(periodRange('mtd', now)).toMatchObject({ from: '2026-12-01', days: 12 });
    expect(previousLabel(periodRange('today', now))).toBe('vs yesterday');
    expect(previousLabel(p)).toBe('vs previous 30 days');
  });
  it('starts the financial year on 1 April', () => {
    expect(fyStart('2026-12-12')).toBe('2026-04-01');
    expect(fyStart('2027-03-31')).toBe('2026-04-01');
    expect(fyStart('2027-04-01')).toBe('2027-04-01');
    expect(periodRange('fy', new Date('2027-02-01T06:00:00Z')).from).toBe('2026-04-01');
  });
  it('steps days across month ends', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(31);
    expect(eachDay({ from: '2026-12-30', to: '2027-01-02' })).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
});

describe('tile maths', () => {
  const idx = indexFacts([
    { metric: 'a', day: '2026-12-01', value: 2 },
    { metric: 'a', day: '2026-12-01', value: 1 },
    { metric: 'a', day: '2026-12-03', value: 4 },
    { metric: 'b', day: '2026-12-03', value: 8 },
  ]);
  const r = { from: '2026-12-01', to: '2026-12-03' };
  it('totals and daily series with zero-filled gaps', () => {
    expect(total(idx, 'a', r)).toBe(7);
    expect(total(idx, 'a', { from: '2026-12-02', to: '2026-12-03' })).toBe(4);
    expect(total(idx, 'missing', r)).toBe(0);
    expect(series(idx, 'a', r)).toEqual([3, 0, 4]);
  });
  it('ratios leave gaps where nothing happened', () => {
    expect(ratioSeries(idx, 'a', 'b', r, 100)).toEqual([null, null, 50]);
    expect(ratio(1, 0)).toBeNull();
    expect(ratio(1, 4, 100)).toBe(25);
  });
  it('change against the previous period', () => {
    expect(change(120, 100)).toBe(20);
    expect(change(0, 0)).toBe(0);
    expect(change(5, 0)).toBeNull();
    expect(change(null, 3)).toBeNull();
  });
  it('buckets long series for light sparklines', () => {
    const long = Array.from({ length: 90 }, () => 1);
    const b = bucket(long, 30);
    expect(b).toHaveLength(30);
    expect(b.reduce((x, y) => (x ?? 0) + (y ?? 0), 0)).toBe(90);
    expect(bucket([1, 2], 30)).toEqual([1, 2]);
  });
});

describe('formats', () => {
  it('Indian money, counts, durations', () => {
    expect(formatTileValue('inr', 1_25_00_000_00)).toBe('₹1.25 Cr');
    expect(formatTileValue('count', 123456)).toBe('1,23,456');
    expect(formatTileValue('percent', 12.345)).toBe('12.3%');
    expect(formatTileValue('count', null)).toBe('No data');
    expect(formatDuration(42)).toBe('42 s');
    expect(formatDuration(65 * 60)).toBe('1 hr 5 min');
    expect(formatDuration(27 * 3600)).toBe('1 d 3 hr');
  });
  it('change label and tone respect which way is better', () => {
    expect(formatChange(12.4)).toBe('+12%');
    expect(formatChange(-3.25)).toBe('-3.3%');
    expect(formatChange(0.1)).toBe('No change');
    expect(changeTone(10, 'up')).toBe('good');
    expect(changeTone(10, 'down')).toBe('bad');
    expect(changeTone(-10, 'down')).toBe('good');
    expect(changeTone(10)).toBe('neutral');
  });
});

describe('catalogue and role dashboards', () => {
  it('every dashboard tile exists, and rollup tiles only use known metrics', () => {
    for (const k of DASHBOARD_KEYS) for (const t of DASHBOARDS[k].tiles) expect(TILES[t], `${k}: ${t}`).toBeDefined();
    for (const t of Object.values(TILES)) for (const m of t.metrics ?? []) expect(ROLLUP_METRICS as readonly string[]).toContain(m);
  });
  it('labels and descriptions have no em or en dashes', () => {
    for (const t of Object.values(TILES)) expect(`${t.label} ${t.description}`).not.toMatch(/[–—]/);
  });
  it('picks the dashboard by role; only directors switch', () => {
    expect(defaultDashboardFor('director')).toBe('director');
    expect(defaultDashboardFor('sales_manager')).toBe('manager');
    expect(defaultDashboardFor('caller')).toBe('caller');
    expect(defaultDashboardFor('accounts')).toBe('accounts');
    expect(defaultDashboardFor('front_desk')).toBeNull();
    expect(canSwitchDashboards('director')).toBe(true);
    expect(canSwitchDashboards('agent')).toBe(false);
  });
});
