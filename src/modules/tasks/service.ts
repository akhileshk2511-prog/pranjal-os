// Pure task logic: recurrence (RRULE subset), grouping for My day, default titles and due presets. IST throughout.
import { istInstant, istParts } from '@/modules/routing/time';

export const TASK_TYPES = ['callback', 'follow_up', 'meeting', 'site_visit', 'document', 'payment', 'custom'] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  callback: 'Callback',
  follow_up: 'Follow up',
  meeting: 'Meeting',
  site_visit: 'Site visit',
  document: 'Document',
  payment: 'Payment',
  custom: 'Task',
};

export function defaultTitle(type: TaskType, who?: string | null): string {
  const n = who ? ` ${who}` : '';
  switch (type) {
    case 'callback':
      return `Call back${n}`;
    case 'follow_up':
      return `Follow up with${n || ' lead'}`;
    case 'meeting':
      return `Meet${n || ' client'}`;
    case 'site_visit':
      return `Site visit${who ? ` with ${who}` : ''}`;
    case 'document':
      return `Collect documents${who ? ` from ${who}` : ''}`;
    case 'payment':
      return `Payment follow up${who ? ` with ${who}` : ''}`;
    default:
      return 'New task';
  }
}

// ---------- recurrence: FREQ=DAILY|WEEKLY|MONTHLY;INTERVAL=n;BYDAY=MO,TU;COUNT=n;UNTIL=YYYYMMDD ----------

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

export interface Recurrence {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  interval: number;
  byDay: number[];
  count: number | null;
  until: string | null;
}

export function parseRRule(rule: string | null | undefined): Recurrence | null {
  if (!rule) return null;
  const parts = Object.fromEntries(
    rule
      .replace(/^RRULE:/i, '')
      .split(';')
      .map((p) => p.split('=') as [string, string])
      .filter(([k, v]) => k && v)
      .map(([k, v]) => [k.toUpperCase(), v.toUpperCase()]),
  ) as Record<string, string>;
  const freq = parts.FREQ;
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') return null;
  const interval = Math.max(1, Math.min(365, Number(parts.INTERVAL ?? 1) || 1));
  const byDay = (parts.BYDAY ?? '')
    .split(',')
    .map((d) => BYDAY.indexOf(d as (typeof BYDAY)[number]))
    .filter((i) => i >= 0)
    .sort();
  const count = parts.COUNT ? Math.max(1, Number(parts.COUNT) || 1) : null;
  const until = parts.UNTIL ? `${parts.UNTIL.slice(0, 4)}-${parts.UNTIL.slice(4, 6)}-${parts.UNTIL.slice(6, 8)}` : null;
  return { freq, interval, byDay, count, until };
}

export function formatRRule(r: Recurrence): string {
  const out = [`FREQ=${r.freq}`];
  if (r.interval > 1) out.push(`INTERVAL=${r.interval}`);
  if (r.byDay.length) out.push(`BYDAY=${r.byDay.map((d) => BYDAY[d]).join(',')}`);
  if (r.count) out.push(`COUNT=${r.count}`);
  if (r.until) out.push(`UNTIL=${r.until.replaceAll('-', '')}`);
  return out.join(';');
}

function addDaysIso(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

function addMonthsIso(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/**
 * Next due time after `prev`, keeping the IST time of day. `occurrence` is the 1-based index of `prev`
 * (for COUNT). Returns null when the series has ended.
 */
export function nextOccurrence(rule: string | Recurrence | null, prev: Date, occurrence = 1): Date | null {
  const r = typeof rule === 'string' || rule == null ? parseRRule(rule) : rule;
  if (!r) return null;
  if (r.count != null && occurrence >= r.count) return null;
  const p = istParts(prev);
  let date: string;
  if (r.freq === 'DAILY') date = addDaysIso(p.date, r.interval);
  else if (r.freq === 'MONTHLY') date = addMonthsIso(p.date, r.interval);
  else if (r.byDay.length === 0) date = addDaysIso(p.date, 7 * r.interval);
  else {
    // Next listed weekday in this week, else the first listed weekday `interval` weeks on.
    const later = r.byDay.find((d) => d > p.dow);
    date = later != null ? addDaysIso(p.date, later - p.dow) : addDaysIso(p.date, 7 * r.interval - p.dow + r.byDay[0]!);
  }
  if (r.until && date > r.until) return null;
  return istInstant(date, p.minute);
}

// ---------- grouping for My day and the tasks page ----------

export type TaskGroup = 'overdue' | 'today' | 'tomorrow' | 'upcoming' | 'someday' | 'done';

export function groupOf(t: { dueAt: Date | string | null; status: string }, now: Date = new Date()): TaskGroup {
  if (t.status === 'done' || t.status === 'cancelled') return 'done';
  if (!t.dueAt) return 'someday';
  const due = t.dueAt instanceof Date ? t.dueAt : new Date(t.dueAt);
  if (due.getTime() < now.getTime()) return 'overdue';
  const today = istParts(now).date;
  const d = istParts(due).date;
  if (d === today) return 'today';
  if (d === addDaysIso(today, 1)) return 'tomorrow';
  return 'upcoming';
}

export const GROUP_ORDER: TaskGroup[] = ['overdue', 'today', 'tomorrow', 'upcoming', 'someday', 'done'];
export const GROUP_LABEL: Record<TaskGroup, string> = {
  overdue: 'Overdue',
  today: 'Today',
  tomorrow: 'Tomorrow',
  upcoming: 'Upcoming',
  someday: 'No due date',
  done: 'Done',
};

export function groupTasks<T extends { dueAt: Date | string | null; status: string }>(tasks: T[], now: Date = new Date()): Record<TaskGroup, T[]> {
  const out: Record<TaskGroup, T[]> = { overdue: [], today: [], tomorrow: [], upcoming: [], someday: [], done: [] };
  for (const t of tasks) out[groupOf(t, now)].push(t);
  const ts = (x: T) => (x.dueAt ? new Date(x.dueAt).getTime() : Number.MAX_SAFE_INTEGER);
  for (const g of GROUP_ORDER) out[g].sort((a, b) => ts(a) - ts(b));
  return out;
}

/** Quick due presets shown as chips in the task dialog and snooze menu. */
export function duePresets(now: Date = new Date()): { key: string; label: string; at: Date }[] {
  const p = istParts(now);
  const tomorrow = addDaysIso(p.date, 1);
  const inHour = new Date(Math.ceil((now.getTime() + 60 * 60_000) / (15 * 60_000)) * 15 * 60_000);
  const out = [{ key: '1h', label: 'In 1 hour', at: inHour }];
  if (p.minute < 18 * 60) out.push({ key: 'today6', label: 'Today 6 PM', at: istInstant(p.date, 18 * 60) });
  out.push({ key: 'tom10', label: 'Tomorrow 10 AM', at: istInstant(tomorrow, 10 * 60) });
  const daysToMon = ((8 - p.dow) % 7) || 7;
  out.push({ key: 'nextweek', label: 'Next Monday 10 AM', at: istInstant(addDaysIso(p.date, daysToMon), 10 * 60) });
  return out;
}
