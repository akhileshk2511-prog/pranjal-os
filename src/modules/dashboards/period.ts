// Dashboard periods in IST calendar days. Pure, safe on server and client.

export const PERIODS = ['today', '7d', '30d', 'mtd', '90d', 'fy'] as const;
export type PeriodKey = (typeof PERIODS)[number];
export const DEFAULT_PERIOD: PeriodKey = '30d';

export const PERIOD_LABEL: Record<PeriodKey, string> = {
  today: 'Today',
  '7d': '7 days',
  '30d': '30 days',
  mtd: 'This month',
  '90d': '90 days',
  fy: 'This financial year',
};

/** Inclusive IST date range, YYYY-MM-DD. */
export interface DateRange {
  from: string;
  to: string;
}

export interface PeriodRange extends DateRange {
  key: PeriodKey;
  label: string;
  days: number;
  /** The same number of days just before `from`, for the change figure. */
  previous: DateRange;
}

const DAY = 86_400_000;
const IST_OFFSET = 330 * 60_000;

export function isPeriod(v: unknown): v is PeriodKey {
  return typeof v === 'string' && (PERIODS as readonly string[]).includes(v);
}

/** Today's date in India as YYYY-MM-DD. */
export function istDate(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;
}

/** Every date from `from` to `to`, inclusive. */
export function eachDay(r: DateRange): string[] {
  const out: string[] = [];
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Indian financial year starts on 1 April. */
export function fyStart(date: string): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return `${m >= 4 ? y : y - 1}-04-01`;
}

export function periodRange(key: PeriodKey, now: Date = new Date()): PeriodRange {
  const to = istDate(now);
  let from: string;
  switch (key) {
    case 'today':
      from = to;
      break;
    case '7d':
      from = addDays(to, -6);
      break;
    case '30d':
      from = addDays(to, -29);
      break;
    case '90d':
      from = addDays(to, -89);
      break;
    case 'mtd':
      from = `${to.slice(0, 7)}-01`;
      break;
    case 'fy':
      from = fyStart(to);
      break;
  }
  const days = daysBetween(from, to);
  const prevTo = addDays(from, -1);
  return { key, label: PERIOD_LABEL[key], from, to, days, previous: { from: addDays(prevTo, -(days - 1)), to: prevTo } };
}

/** "vs previous 30 days", "vs yesterday". */
export function previousLabel(p: PeriodRange): string {
  if (p.key === 'today') return 'vs yesterday';
  if (p.days === 1) return 'vs the day before';
  return `vs previous ${p.days} days`;
}
