// Pure timeline helpers: filter groups, day grouping (IST), mention parsing, cursors. Unit tested.
import type { ActivityType, MentionUser, TimelineFilter, TimelineItem } from './types';

export const FILTER_TYPES: Record<Exclude<TimelineFilter, 'all'>, ActivityType[]> = {
  calls: ['call'],
  messages: ['whatsapp', 'sms', 'email', 'instagram', 'listing_shared', 'listing_opened'],
  notes: ['note'],
  tasks: ['task'],
  visits: ['visit'],
  system: [
    'stage_change', 'assignment', 'merge', 'enquiry', 'system', 'field_change', 'ai', 'document', 'payment', 'offer',
    'lease_event', 'deposit_event',
  ],
};

export const FILTER_LABELS: Record<TimelineFilter, string> = {
  all: 'All',
  calls: 'Calls',
  messages: 'Messages',
  notes: 'Notes',
  tasks: 'Tasks',
  visits: 'Visits',
  system: 'System',
};

export function typesFor(filter: TimelineFilter): ActivityType[] | null {
  return filter === 'all' ? null : FILTER_TYPES[filter];
}

export function matchesFilter(type: ActivityType, filter: TimelineFilter): boolean {
  const t = typesFor(filter);
  return t === null || t.includes(type);
}

const IST_OFFSET_MS = 330 * 60 * 1000;
const dayKey = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** Groups items (already newest first) into IST days labelled Today, Yesterday or a date. */
export function groupByDay(items: TimelineItem[], now: Date = new Date()): { key: string; label: string; items: TimelineItem[] }[] {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000));
  const groups: { key: string; label: string; items: TimelineItem[] }[] = [];
  for (const it of items) {
    const k = dayKey(new Date(it.occurredAt));
    let g = groups[groups.length - 1];
    if (!g || g.key !== k) {
      const label =
        k === today
          ? 'Today'
          : k === yesterday
            ? 'Yesterday'
            : new Date(it.occurredAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: k.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
                timeZone: 'Asia/Kolkata',
              });
      g = { key: k, label, items: [] };
      groups.push(g);
    }
    g.items.push(it);
  }
  return groups;
}

/**
 * Finds @mentions of known users in a note. Matches "@Full Name" (case-insensitive, longest names first so
 * "@Asha Testagent" wins over "@Asha"), also first-name-only mentions when the first name is unique.
 */
export function parseMentions(body: string, users: MentionUser[]): string[] {
  const found = new Set<string>();
  const lower = body.toLowerCase();
  const candidates: { token: string; id: string }[] = [];
  const firstNameCount = new Map<string, number>();
  for (const u of users) {
    const first = u.fullName.split(/\s+/)[0]?.toLowerCase();
    if (first) firstNameCount.set(first, (firstNameCount.get(first) ?? 0) + 1);
  }
  for (const u of users) {
    candidates.push({ token: `@${u.fullName.toLowerCase()}`, id: u.id });
    const first = u.fullName.split(/\s+/)[0]?.toLowerCase();
    if (first && firstNameCount.get(first) === 1) candidates.push({ token: `@${first}`, id: u.id });
  }
  candidates.sort((a, b) => b.token.length - a.token.length);
  const consumed: [number, number][] = [];
  for (const c of candidates) {
    let from = 0;
    for (;;) {
      const at = lower.indexOf(c.token, from);
      if (at === -1) break;
      const end = at + c.token.length;
      const next = lower[end];
      const boundary = next === undefined || !/[a-z0-9]/.test(next);
      const overlaps = consumed.some(([s, e]) => at < e && end > s);
      if (boundary && !overlaps) {
        found.add(c.id);
        consumed.push([at, end]);
      }
      from = end;
    }
  }
  return [...found];
}

/** Keyset cursor: occurredAt ISO + id. */
export function encodeCursor(item: Pick<TimelineItem, 'occurredAt' | 'id'>): string {
  return `${item.occurredAt}|${item.id}`;
}

export function decodeCursor(cursor: string | null | undefined): { at: Date; id: string } | null {
  if (!cursor) return null;
  const [iso, id] = cursor.split('|');
  if (!iso || !id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : { at, id };
}

/** Merges a realtime item into a newest-first list without duplicates. */
export function mergeItem(items: TimelineItem[], item: TimelineItem): TimelineItem[] {
  if (items.some((i) => i.id === item.id)) return items.map((i) => (i.id === item.id ? item : i));
  const next = [...items, item];
  next.sort((a, b) => (a.occurredAt === b.occurredAt ? (a.id < b.id ? 1 : -1) : a.occurredAt < b.occurredAt ? 1 : -1));
  return next;
}
