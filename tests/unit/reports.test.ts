// M14 lane D pure helpers: IST ranges, schedule cadence, Indian formats, totals, CSV safety.
import { describe, expect, it } from 'vitest';
import { cadenceLabel, cadenceToCron, cronToCadence, nextRunAt, resolveRange, scheduleWindow } from '@/modules/reports/range';
import { computeTotals, exportValue, formatCell, type ReportResult } from '@/modules/reports/types';
import { exportFilename, reportCsv } from '@/modules/reports/export';
import { customDefinitionSchema } from '@/modules/reports/custom';

// 12 Dec 2026, 1:30 AM IST (still 11 Dec in UTC).
const NOW = new Date('2026-12-11T20:00:00Z');

describe('ranges', () => {
  it('uses the IST calendar day', () => {
    expect(resolveRange({ preset: 'today' }, NOW)).toEqual({ preset: 'today', from: '2026-12-12', to: '2026-12-12' });
    expect(resolveRange({}, NOW)).toEqual({ preset: '30d', from: '2026-11-13', to: '2026-12-12' });
    expect(resolveRange({ preset: 'mtd' }, NOW).from).toBe('2026-12-01');
    expect(resolveRange({ preset: 'last_month' }, NOW)).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    expect(resolveRange({ preset: 'qtd' }, NOW).from).toBe('2026-10-01');
  });
  it('starts the financial year in April', () => {
    expect(resolveRange({ preset: 'fy' }, NOW).from).toBe('2026-04-01');
    expect(resolveRange({ preset: 'fy' }, new Date('2027-02-10T06:00:00Z')).from).toBe('2026-04-01');
  });
  it('accepts custom ranges, swaps reversed ones and ignores junk', () => {
    expect(resolveRange({ preset: 'custom', from: '2026-10-05', to: '2026-10-01' }, NOW)).toMatchObject({ from: '2026-10-01', to: '2026-10-05' });
    expect(resolveRange({ from: "2026-01-01'; drop table x", to: '2026-02-01' }, NOW).preset).toBe('30d');
    const long = resolveRange({ from: '2010-01-01', to: '2026-12-01' }, NOW);
    expect(long.from > '2023-01-01').toBe(true);
  });
});

describe('schedule cadence', () => {
  it('round trips cron and labels in IST', () => {
    const w = { frequency: 'weekly' as const, hour: 9, minute: 30, weekday: 1 };
    expect(cadenceToCron(w)).toBe('30 9 * * 1');
    expect(cronToCadence('30 9 * * 1')).toEqual(w);
    expect(cadenceLabel(w)).toBe('Every Monday at 9:30 AM');
    expect(cronToCadence('0 8 15 * *')).toEqual({ frequency: 'monthly', hour: 8, minute: 0, monthDay: 15 });
    expect(cronToCadence('*/5 * * * *')).toBeNull();
  });
  it('finds the next run after now', () => {
    // Daily 8 AM IST after 1:30 AM IST on 12 Dec is 12 Dec 2:30 AM UTC.
    expect(nextRunAt({ frequency: 'daily', hour: 8, minute: 0 }, NOW).toISOString()).toBe('2026-12-12T02:30:00.000Z');
    // 12 Dec 2026 is a Saturday; next Monday 9:30 IST is 14 Dec 04:00 UTC.
    expect(nextRunAt({ frequency: 'weekly', hour: 9, minute: 30, weekday: 1 }, NOW).toISOString()).toBe('2026-12-14T04:00:00.000Z');
    expect(nextRunAt({ frequency: 'monthly', hour: 7, minute: 0, monthDay: 1 }, NOW).toISOString()).toBe('2027-01-01T01:30:00.000Z');
  });
  it('reports on yesterday, the last week or last month', () => {
    expect(scheduleWindow({ frequency: 'daily', hour: 8, minute: 0 }, NOW)).toEqual({ from: '2026-12-11', to: '2026-12-11' });
    expect(scheduleWindow({ frequency: 'weekly', hour: 8, minute: 0 }, NOW)).toEqual({ from: '2026-12-05', to: '2026-12-11' });
    expect(scheduleWindow({ frequency: 'monthly', hour: 8, minute: 0 }, NOW)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });
});

describe('cells, totals and exports', () => {
  it('formats in Indian style', () => {
    expect(formatCell('money', 1_25_00_000_00)).toBe('₹1,25,00,000');
    expect(formatCell('count', 123456)).toBe('1,23,456');
    expect(formatCell('percent', 12.34)).toBe('12.3%');
    expect(formatCell('minutes', 95)).toBe('1 h 35 min');
    expect(formatCell('count', null)).toBe('-');
    expect(exportValue('money', 12_345_67)).toBe(12345.67);
  });
  it('sums counts and money but not ratios', () => {
    const cols = [{ key: 'a', label: 'A', kind: 'text' as const }, { key: 'n', label: 'N', kind: 'count' as const }, { key: 'p', label: 'P', kind: 'percent' as const }, { key: 'm', label: 'M', kind: 'minutes' as const, total: 'avg' as const }];
    expect(computeTotals(cols, [{ a: 'x', n: 2, p: 10, m: 4 }, { a: 'y', n: 3, p: 30, m: 6 }])).toEqual({ a: 'Total', n: 5, p: null, m: 5 });
    expect(computeTotals(cols, [{ a: 'x', n: 2, p: 10, m: 1 }])).toBeNull();
  });
  it('writes a CSV with rupees, totals and no spreadsheet formulas', () => {
    const res: ReportResult = {
      key: 'k', name: 'Leads by source', description: '', columns: [{ key: 's', label: 'Source', kind: 'text' }, { key: 'v', label: 'Value', kind: 'money' }],
      rows: [{ s: '=HYPERLINK("x")', v: 150000 }, { s: 'Website, organic', v: 50 }], totals: { s: 'Total', v: 150050 }, chart: null, from: '2026-11-01', to: '2026-11-30', ms: 1, truncated: false,
    };
    const csv = reportCsv(res);
    expect(csv.startsWith('﻿Source,Value (₹)')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")",1500`);
    expect(csv).toContain('"Website, organic",0.5');
    expect(csv.trim().endsWith('Total,1500.5')).toBe(true);
    expect(exportFilename(res, 'xlsx')).toBe('leads-by-source-2026-11-01-to-2026-11-30.xlsx');
  });
});

describe('custom definition', () => {
  it('only accepts whitelisted keys', () => {
    expect(customDefinitionSchema.safeParse({ object: 'leads', groupBy: ['source'], measures: ['count'] }).success).toBe(true);
    expect(customDefinitionSchema.safeParse({ object: 'leads', groupBy: ['l.phone'], measures: ['count'] }).success).toBe(false);
    expect(customDefinitionSchema.safeParse({ object: 'contacts', groupBy: ['x'], measures: ['count'] }).success).toBe(false);
    expect(customDefinitionSchema.safeParse({ object: 'leads', groupBy: ['source'], measures: [] }).success).toBe(false);
    expect(customDefinitionSchema.safeParse({ object: 'leads', mode: 'list', fields: ['code', 'source'] }).success).toBe(true);
    expect(customDefinitionSchema.safeParse({ object: 'leads', groupBy: ['source'], measures: ['count'], filters: [{ field: 'code', value: 'x' }] }).success).toBe(false);
  });
});
