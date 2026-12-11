// Working-hours arithmetic in India time (Asia/Kolkata, UTC+05:30, no daylight saving).
// Pure and synchronous so the routing evaluator and SLA timers stay well under 1 ms.

export const IST_OFFSET_MIN = 330;
export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type DayKey = (typeof DAY_KEYS)[number];

/** Accepts both stored shapes: { open, close } and ['10:00', '20:00']. null means closed. */
export type DayHoursInput = { open: string; close: string } | [string, string] | null | undefined;
export type WorkingHoursInput = Partial<Record<DayKey, DayHoursInput>>;

export interface Holiday {
  /** YYYY-MM-DD in IST. */
  date: string;
  name?: string;
  /** Partial day closure, HH:MM. Both null means closed all day. */
  startsAt?: string | null;
  endsAt?: string | null;
}

export interface Calendar {
  hours: WorkingHoursInput;
  holidays: Holiday[];
}

export const DEFAULT_HOURS: WorkingHoursInput = {
  mon: { open: '10:00', close: '19:30' },
  tue: { open: '10:00', close: '19:30' },
  wed: { open: '10:00', close: '19:30' },
  thu: { open: '10:00', close: '19:30' },
  fri: { open: '10:00', close: '19:30' },
  sat: { open: '10:00', close: '19:30' },
  sun: null,
};

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
}

export function dayWindow(d: DayHoursInput): { open: number; close: number } | null {
  if (!d) return null;
  const [o, c] = Array.isArray(d) ? d : [d.open, d.close];
  if (!o || !c) return null;
  const open = toMinutes(o);
  const close = toMinutes(c);
  return close > open ? { open, close } : null;
}

/** IST wall-clock parts of an instant. */
export function istParts(at: Date): { date: string; dow: number; minute: number } {
  const shifted = new Date(at.getTime() + IST_OFFSET_MIN * 60_000);
  const date = shifted.toISOString().slice(0, 10);
  return { date, dow: shifted.getUTCDay(), minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes() };
}

/** UTC instant for an IST date (YYYY-MM-DD) plus minutes after IST midnight. */
export function istInstant(date: string, minute: number): Date {
  const midnightUtc = Date.parse(`${date}T00:00:00Z`) - IST_OFFSET_MIN * 60_000;
  return new Date(midnightUtc + minute * 60_000);
}

function addDays(date: string, n: number): string {
  const t = Date.parse(`${date}T00:00:00Z`) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Open windows (minutes after IST midnight) for one IST date, minus holiday closures. */
export function openWindows(cal: Calendar, date: string, dow: number): { open: number; close: number }[] {
  const base = dayWindow(cal.hours[DAY_KEYS[dow]!]);
  if (!base) return [];
  const hol = cal.holidays.filter((h) => h.date === date);
  let windows = [base];
  for (const h of hol) {
    if (!h.startsAt || !h.endsAt) return [];
    const s = toMinutes(h.startsAt);
    const e = toMinutes(h.endsAt);
    windows = windows.flatMap((w) => {
      const out: { open: number; close: number }[] = [];
      if (s > w.open) out.push({ open: w.open, close: Math.min(s, w.close) });
      if (e < w.close) out.push({ open: Math.max(e, w.open), close: w.close });
      return out.filter((x) => x.close > x.open);
    });
  }
  return windows;
}

export function isHoliday(cal: Calendar, at: Date): boolean {
  const { date } = istParts(at);
  return cal.holidays.some((h) => h.date === date && (!h.startsAt || !h.endsAt));
}

export function isOpen(cal: Calendar, at: Date): boolean {
  const { date, dow, minute } = istParts(at);
  return openWindows(cal, date, dow).some((w) => minute >= w.open && minute < w.close);
}

/** The instant itself when open, else the start of the next open window (searches 21 days ahead). */
export function nextOpen(cal: Calendar, at: Date): Date {
  const p = istParts(at);
  for (let i = 0; i < 21; i++) {
    const date = addDays(p.date, i);
    const dow = (p.dow + i) % 7;
    for (const w of openWindows(cal, date, dow)) {
      if (i === 0 && p.minute >= w.close) continue;
      if (i === 0 && p.minute >= w.open) return at;
      return istInstant(date, w.open);
    }
  }
  return at;
}

/**
 * Adds working minutes to an instant: the clock only runs inside open windows, so a lead that arrives at
 * 9 PM with a 5 minute SLA is due at 10:05 the next working morning.
 */
export function addWorkingMinutes(cal: Calendar, from: Date, minutes: number): Date {
  let remaining = Math.max(0, Math.round(minutes));
  let cursor = nextOpen(cal, from);
  for (let guard = 0; guard < 60; guard++) {
    const p = istParts(cursor);
    const w = openWindows(cal, p.date, p.dow).find((x) => p.minute >= x.open && p.minute < x.close);
    if (!w) {
      cursor = nextOpen(cal, new Date(cursor.getTime() + 60_000));
      continue;
    }
    const left = w.close - p.minute;
    if (remaining <= left) return new Date(cursor.getTime() + remaining * 60_000);
    remaining -= left;
    cursor = nextOpen(cal, istInstant(p.date, w.close));
  }
  return cursor;
}

/** "HH:MM" strings for an optional rule window; days are 0 (Sun) to 6 (Sat). */
export function inRuleHours(hours: { days: number[]; from: string; to: string } | undefined, at: Date): boolean {
  if (!hours) return true;
  const { dow, minute } = istParts(at);
  if (hours.days.length && !hours.days.includes(dow)) return false;
  const from = toMinutes(hours.from);
  const to = toMinutes(hours.to);
  // Overnight windows such as 20:00 to 09:00 wrap past midnight.
  return from <= to ? minute >= from && minute < to : minute >= from || minute < to;
}
