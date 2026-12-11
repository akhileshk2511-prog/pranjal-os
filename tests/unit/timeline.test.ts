// Timeline helpers (M4 C2): day grouping in IST, mention parsing, keyset cursors, realtime merge, filters.
import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor, groupByDay, matchesFilter, mergeItem, parseMentions, typesFor } from '@/modules/timeline/service';
import type { TimelineItem } from '@/modules/timeline/types';
import { neighbours } from '@/modules/leads/detail/nav';

const item = (id: string, occurredAt: string, type: TimelineItem['type'] = 'note'): TimelineItem => ({
  id, type, title: type, body: null, meta: {}, occurredAt, isPinned: false, actorUserId: null, actorName: null, leadId: null, refTable: null, refId: null,
});

describe('groupByDay', () => {
  const now = new Date('2026-12-11T10:00:00+05:30');
  it('labels Today, Yesterday and older dates by IST calendar day', () => {
    const groups = groupByDay(
      [
        item('a', '2026-12-11T09:00:00+05:30'),
        item('b', '2026-12-11T00:10:00+05:30'), // still today in IST although UTC says yesterday
        item('c', '2026-12-10T23:50:00+05:30'),
        item('d', '2026-12-02T12:00:00+05:30'),
        item('e', '2025-11-30T12:00:00+05:30'),
      ],
      now,
    );
    expect(groups.map((g) => g.label)).toEqual(['Today', 'Yesterday', '2 Dec', '30 Nov 2025']);
    expect(groups[0]!.items.map((i) => i.id)).toEqual(['a', 'b']);
  });
  it('returns nothing for no items', () => {
    expect(groupByDay([], now)).toEqual([]);
  });
});

describe('parseMentions', () => {
  const users = [
    { id: 'u1', fullName: 'Asha Rao' },
    { id: 'u2', fullName: 'Asha Kulkarni' },
    { id: 'u3', fullName: 'Rohan Mehta' },
    { id: 'u4', fullName: 'Rohan Mehta Junior' },
  ];
  it('matches full names case-insensitively and prefers the longest name', () => {
    expect(parseMentions('Ping @asha rao and @Rohan Mehta Junior please', users).sort()).toEqual(['u1', 'u4']);
  });
  it('accepts a unique first name but not an ambiguous one', () => {
    const team = [...users, { id: 'u5', fullName: 'Meghna Shah' }];
    expect(parseMentions('@Meghna can you call?', team)).toEqual(['u5']);
    expect(parseMentions('@Asha can you call?', team)).toEqual([]);
  });
  it('requires a word boundary and ignores emails', () => {
    expect(parseMentions('@Asha Raos', users)).toEqual([]);
    expect(parseMentions('mail asha@asha rao.com', users)).toEqual(['u1']);
    expect(parseMentions('no mentions here', users)).toEqual([]);
  });
  it('dedupes repeated mentions', () => {
    expect(parseMentions('@Asha Rao @Asha Rao', users)).toEqual(['u1']);
  });
});

describe('cursor', () => {
  it('round-trips and rejects garbage', () => {
    const c = encodeCursor({ occurredAt: '2026-12-11T04:30:00.000Z', id: '0b7d6f2e-8c1a-4a57-9a65-2f0d7f3d1c11' });
    expect(decodeCursor(c)).toEqual({ at: new Date('2026-12-11T04:30:00.000Z'), id: '0b7d6f2e-8c1a-4a57-9a65-2f0d7f3d1c11' });
    expect(decodeCursor(null)).toBeNull();
    expect(decodeCursor('nope')).toBeNull();
    expect(decodeCursor('not-a-date|0b7d6f2e-8c1a-4a57-9a65-2f0d7f3d1c11')).toBeNull();
    expect(decodeCursor("2026-12-11T04:30:00Z|1' or 1=1")).toBeNull();
  });
});

describe('mergeItem', () => {
  it('inserts newest first and replaces duplicates', () => {
    const list = [item('b', '2026-12-11T05:00:00Z'), item('a', '2026-12-11T04:00:00Z')];
    const merged = mergeItem(list, item('c', '2026-12-11T06:00:00Z'));
    expect(merged.map((i) => i.id)).toEqual(['c', 'b', 'a']);
    const again = mergeItem(merged, { ...item('b', '2026-12-11T05:00:00Z'), isPinned: true });
    expect(again).toHaveLength(3);
    expect(again.find((i) => i.id === 'b')?.isPinned).toBe(true);
  });
});

describe('filters', () => {
  it('maps activity types to filter chips', () => {
    expect(typesFor('all')).toBeNull();
    expect(matchesFilter('call', 'calls')).toBe(true);
    expect(matchesFilter('whatsapp', 'messages')).toBe(true);
    expect(matchesFilter('note', 'messages')).toBe(false);
    expect(matchesFilter('visit', 'visits')).toBe(true);
    expect(matchesFilter('stage_change', 'system')).toBe(true);
    expect(matchesFilter('anything' as TimelineItem['type'], 'all')).toBe(true);
  });
});

describe('lead list neighbours', () => {
  it('finds previous and next ids from the list order', () => {
    expect(neighbours(['a', 'b', 'c'], 'b')).toEqual({ prev: 'a', next: 'c' });
    expect(neighbours(['a', 'b', 'c'], 'a')).toEqual({ prev: null, next: 'b' });
    expect(neighbours(['a'], 'z')).toEqual({ prev: null, next: null });
  });
});
