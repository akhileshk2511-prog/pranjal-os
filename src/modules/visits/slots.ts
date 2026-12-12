// Slot finder (pure). Suggests the next free visit slots for an agent in India Standard Time.
// Rules: working hours, a minimum notice, a travel buffer around existing visits, no Sunday by default.
export interface Busy {
  start: Date;
  end: Date;
}

export interface SlotOptions {
  now: Date;
  busy: Busy[];
  /** Visit length in minutes (default 60). */
  durationMin?: number;
  /** Travel buffer kept free before and after other visits (default 30). */
  bufferMin?: number;
  /** Earliest start, minutes from now (default 120). */
  minNoticeMin?: number;
  /** Working window in IST hours, [start, end) (default 10 to 19). */
  workStartHour?: number;
  workEndHour?: number;
  /** Slot grid in minutes (default 30). */
  stepMin?: number;
  /** Days ahead to search (default 7). */
  days?: number;
  /** Days of week closed, 0 = Sunday (default none: brokers show flats on Sundays). */
  closedDays?: number[];
  /** How many slots to return (default 6). */
  limit?: number;
}

export interface Slot {
  start: string; // ISO
  end: string; // ISO
  label: string; // "Tomorrow, 11:00 am"
}

const IST_OFFSET_MIN = 330;
const MIN = 60_000;

/** IST calendar parts for an instant. India has no daylight saving, so a fixed offset is exact. */
export function istParts(d: Date): { y: number; m: number; day: number; dow: number; h: number; min: number } {
  const t = new Date(d.getTime() + IST_OFFSET_MIN * MIN);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), day: t.getUTCDate(), dow: t.getUTCDay(), h: t.getUTCHours(), min: t.getUTCMinutes() };
}

/** The instant for an IST wall-clock time. */
export function istInstant(y: number, m: number, day: number, h: number, min = 0): Date {
  return new Date(Date.UTC(y, m, day, h, min) - IST_OFFSET_MIN * MIN);
}

function overlaps(aStart: number, aEnd: number, b: Busy, bufferMs: number): boolean {
  return aStart < b.end.getTime() + bufferMs && aEnd > b.start.getTime() - bufferMs;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function timeLabel(d: Date): string {
  const p = istParts(d);
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${h12}:${String(p.min).padStart(2, '0')} ${p.h < 12 ? 'am' : 'pm'}`;
}

/** "Today, 4:30 pm", "Tomorrow, 11:00 am", "Saturday 14 Dec, 10:00 am" (IST). */
export function slotLabel(d: Date, now: Date): string {
  const a = istParts(d);
  const n = istParts(now);
  const dayDiff = Math.round((Date.UTC(a.y, a.m, a.day) - Date.UTC(n.y, n.m, n.day)) / 86_400_000);
  const day = dayDiff === 0 ? 'Today' : dayDiff === 1 ? 'Tomorrow' : `${DAY_NAMES[a.dow]} ${a.day} ${MONTHS[a.m]}`;
  return `${day}, ${timeLabel(d)}`;
}

export function findSlots(o: SlotOptions): Slot[] {
  const duration = (o.durationMin ?? 60) * MIN;
  const buffer = (o.bufferMin ?? 30) * MIN;
  const step = (o.stepMin ?? 30) * MIN;
  const startH = o.workStartHour ?? 10;
  const endH = o.workEndHour ?? 19;
  const closed = new Set(o.closedDays ?? []);
  const limit = o.limit ?? 6;
  const earliest = o.now.getTime() + (o.minNoticeMin ?? 120) * MIN;
  const busy = [...o.busy].sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: Slot[] = [];
  const today = istParts(o.now);
  for (let d = 0; d < (o.days ?? 7) && out.length < limit; d++) {
    const dayStart = istInstant(today.y, today.m, today.day + d, startH);
    const dayEnd = istInstant(today.y, today.m, today.day + d, endH);
    if (closed.has(istParts(dayStart).dow)) continue;
    // Spread suggestions: at most 3 per day so the list offers a choice of days.
    let perDay = 0;
    for (let t = dayStart.getTime(); t + duration <= dayEnd.getTime() && out.length < limit && perDay < 3; t += step) {
      if (t < earliest) continue;
      if (busy.some((b) => overlaps(t, t + duration, b, buffer))) continue;
      const s = new Date(t);
      out.push({ start: s.toISOString(), end: new Date(t + duration).toISOString(), label: slotLabel(s, o.now) });
      perDay++;
      t += step; // leave a gap between suggestions on the same day
    }
  }
  return out;
}

/** True when [start, end) clashes with any busy block (buffer included). */
export function clashes(start: Date, end: Date, busy: Busy[], bufferMin = 0): boolean {
  return busy.some((b) => overlaps(start.getTime(), end.getTime(), b, bufferMin * MIN));
}
