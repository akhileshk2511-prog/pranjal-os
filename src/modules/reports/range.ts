// Date ranges (IST calendar days) and schedule cadence for reports. Pure, so it is unit tested without a clock.

export type RangePreset = 'today' | '7d' | '30d' | '90d' | 'mtd' | 'last_month' | 'qtd' | 'fy' | 'custom';

export const PRESET_LABEL: Record<Exclude<RangePreset, 'custom'>, string> = {
  today: 'Today',
  '7d': '7 days',
  '30d': '30 days',
  '90d': '90 days',
  mtd: 'This month',
  last_month: 'Last month',
  qtd: 'This quarter',
  fy: 'This FY',
};

const DAY = 86_400_000;
const IST = 330 * 60_000;

export const istDate = (now: Date): string => new Date(now.getTime() + IST).toISOString().slice(0, 10);
const addDays = (d: string, n: number): string => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** Resolves a preset (or a custom from/to) to inclusive IST dates. Custom ranges are capped at 3 years. */
export function resolveRange(input: { preset?: string | null; from?: string | null; to?: string | null }, now: Date): { preset: RangePreset; from: string; to: string } {
  const today = istDate(now);
  const [y, m] = today.split('-').map(Number) as [number, number];
  const p = input.preset as RangePreset | undefined;
  if (isDate(input.from) && isDate(input.to) && (!p || p === 'custom')) {
    let from = input.from;
    let to = input.to;
    if (from > to) [from, to] = [to, from];
    if (Date.parse(to) - Date.parse(from) > 3 * 366 * DAY) from = addDays(to, -3 * 366);
    return { preset: 'custom', from, to };
  }
  switch (p) {
    case 'today':
      return { preset: 'today', from: today, to: today };
    case '7d':
      return { preset: '7d', from: addDays(today, -6), to: today };
    case '90d':
      return { preset: '90d', from: addDays(today, -89), to: today };
    case 'mtd':
      return { preset: 'mtd', from: `${today.slice(0, 7)}-01`, to: today };
    case 'last_month': {
      const first = `${today.slice(0, 7)}-01`;
      const end = addDays(first, -1);
      return { preset: 'last_month', from: `${end.slice(0, 7)}-01`, to: end };
    }
    case 'qtd': {
      const qm = Math.floor((m - 1) / 3) * 3 + 1;
      return { preset: 'qtd', from: `${y}-${String(qm).padStart(2, '0')}-01`, to: today };
    }
    case 'fy': {
      // Indian financial year: 1 April to 31 March.
      const fyStart = m >= 4 ? y : y - 1;
      return { preset: 'fy', from: `${fyStart}-04-01`, to: today };
    }
    default:
      return { preset: '30d', from: addDays(today, -29), to: today };
  }
}

export function rangeLabel(from: string, to: string): string {
  const f = (d: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  return from === to ? f(from) : `${f(from)} to ${f(to)}`;
}

// ---------- schedules ----------

export type Frequency = 'daily' | 'weekly' | 'monthly';
export interface Cadence {
  frequency: Frequency;
  /** 0 to 23, IST. */
  hour: number;
  minute: number;
  /** 0 Sunday to 6 Saturday (weekly). */
  weekday?: number;
  /** 1 to 28 (monthly). */
  monthDay?: number;
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Stored as a 5 field cron in IST: "m h * * *", "m h * * d", "m h d * *". */
export function cadenceToCron(c: Cadence): string {
  if (c.frequency === 'weekly') return `${c.minute} ${c.hour} * * ${c.weekday ?? 1}`;
  if (c.frequency === 'monthly') return `${c.minute} ${c.hour} ${c.monthDay ?? 1} * *`;
  return `${c.minute} ${c.hour} * * *`;
}

export function cronToCadence(cron: string): Cadence | null {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [mi, h, dom, mon, dow] = parts as [string, string, string, string, string];
  const minute = Number(mi);
  const hour = Number(h);
  if (!Number.isInteger(minute) || minute < 0 || minute > 59 || !Number.isInteger(hour) || hour < 0 || hour > 23 || mon !== '*') return null;
  if (dom === '*' && dow === '*') return { frequency: 'daily', hour, minute };
  if (dom === '*' && /^[0-6]$/.test(dow)) return { frequency: 'weekly', hour, minute, weekday: Number(dow) };
  if (dow === '*' && /^\d{1,2}$/.test(dom) && Number(dom) >= 1 && Number(dom) <= 28) return { frequency: 'monthly', hour, minute, monthDay: Number(dom) };
  return null;
}

export function cadenceLabel(c: Cadence): string {
  const t = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' })
    .format(new Date(Date.UTC(2026, 0, 1, c.hour, c.minute)))
    .replace(/\s?(am|pm)$/i, (x) => ` ${x.trim().toUpperCase()}`);
  if (c.frequency === 'weekly') return `Every ${WEEKDAYS[c.weekday ?? 1]} at ${t}`;
  if (c.frequency === 'monthly') return `Monthly on day ${c.monthDay ?? 1} at ${t}`;
  return `Every day at ${t}`;
}

/** Next run strictly after `after`, as a UTC instant. */
export function nextRunAt(c: Cadence, after: Date): Date {
  // Work in IST wall time: shift, compute, shift back.
  const local = new Date(after.getTime() + IST);
  const base = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), c.hour, c.minute);
  for (let i = 0; i < 40; i++) {
    const cand = new Date(base + i * DAY);
    const ok =
      c.frequency === 'daily' ||
      (c.frequency === 'weekly' && cand.getUTCDay() === (c.weekday ?? 1)) ||
      (c.frequency === 'monthly' && cand.getUTCDate() === (c.monthDay ?? 1));
    const utc = new Date(cand.getTime() - IST);
    if (ok && utc.getTime() > after.getTime()) return utc;
  }
  // Monthly can need up to 31 days; 40 covers it. Fallback keeps the type total.
  return new Date(after.getTime() + DAY);
}

/** The window a scheduled run reports on: yesterday for daily, the last 7 days for weekly, last month for monthly. */
export function scheduleWindow(c: Cadence, runAt: Date): { from: string; to: string } {
  const today = istDate(runAt);
  const yesterday = addDays(today, -1);
  if (c.frequency === 'weekly') return { from: addDays(today, -7), to: yesterday };
  if (c.frequency === 'monthly') {
    const first = `${today.slice(0, 7)}-01`;
    const end = addDays(first, -1);
    return { from: `${end.slice(0, 7)}-01`, to: end };
  }
  return { from: yesterday, to: yesterday };
}

const PRESETS: RangePreset[] = ['today', '7d', '30d', '90d', 'mtd', 'last_month', 'qtd', 'fy', 'custom'];
export const isPreset = (v: unknown): v is RangePreset => typeof v === 'string' && (PRESETS as string[]).includes(v);
