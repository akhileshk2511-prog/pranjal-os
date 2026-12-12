// Pure maths for tiles: totals, ratios, change against the previous period, daily series for sparklines.
import { eachDay, type DateRange } from './period';

/** One rollup fact: metric total for a day (already summed over users and sources in scope). */
export interface DayFact {
  metric: string;
  day: string;
  value: number;
}

export type FactIndex = Map<string, Map<string, number>>;

export function indexFacts(rows: DayFact[]): FactIndex {
  const idx: FactIndex = new Map();
  for (const r of rows) {
    let m = idx.get(r.metric);
    if (!m) idx.set(r.metric, (m = new Map()));
    m.set(r.day, (m.get(r.day) ?? 0) + r.value);
  }
  return idx;
}

export function total(idx: FactIndex, metric: string, r: DateRange): number {
  const m = idx.get(metric);
  if (!m) return 0;
  let s = 0;
  for (const [day, v] of m) if (day >= r.from && day <= r.to) s += v;
  return s;
}

export function series(idx: FactIndex, metric: string, r: DateRange): number[] {
  const m = idx.get(metric);
  return eachDay(r).map((d) => m?.get(d) ?? 0);
}

/** Ratio series per day (null where the denominator is zero). */
export function ratioSeries(idx: FactIndex, num: string, den: string, r: DateRange, scale = 1): (number | null)[] {
  const a = series(idx, num, r);
  const b = series(idx, den, r);
  return a.map((v, i) => (b[i] ? (v / b[i]!) * scale : null));
}

export function ratio(numerator: number, denominator: number, scale = 1): number | null {
  return denominator ? (numerator / denominator) * scale : null;
}

/** Percentage change from previous to current. Null when there is nothing to compare against. */
export function change(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** Collapses a long daily series into at most `buckets` points (sums), so a 365 day sparkline stays light. */
export function bucket(values: (number | null)[], buckets = 30, mode: 'sum' | 'mean' = 'sum'): (number | null)[] {
  if (values.length <= buckets) return values;
  const size = Math.ceil(values.length / buckets);
  const out: (number | null)[] = [];
  for (let i = 0; i < values.length; i += size) {
    const chunk = values.slice(i, i + size).filter((v): v is number => v !== null);
    if (!chunk.length) out.push(null);
    else {
      const s = chunk.reduce((a, b) => a + b, 0);
      out.push(mode === 'sum' ? s : s / chunk.length);
    }
  }
  return out;
}
