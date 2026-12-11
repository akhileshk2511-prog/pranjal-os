// Client cache helpers for the timeline infinite queries. Used by the Timeline component and by
// any action UI (log call, task, stage move) that wants its activity to show instantly.
import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { timelineRootKey } from './keys';
import { matchesFilter, mergeItem } from './service';
import type { TimelineFilter, TimelineItem, TimelinePage, TimelineSubject } from './types';

export type TimelineData = InfiniteData<TimelinePage, string | null>;

function filterOf(key: readonly unknown[]): TimelineFilter {
  return (key[3] as TimelineFilter | undefined) ?? 'all';
}

/** Insert or replace an item in every cached filter of this subject that it belongs to. */
export function insertTimelineItem(qc: QueryClient, subject: TimelineSubject, item: TimelineItem, replaceId?: string): void {
  for (const [key, data] of qc.getQueriesData<TimelineData>({ queryKey: timelineRootKey(subject) })) {
    if (!data || !matchesFilter(item.type, filterOf(key))) continue;
    const [first, ...rest] = data.pages;
    if (!first) continue;
    const base = replaceId ? first.items.filter((i) => i.id !== replaceId) : first.items;
    qc.setQueryData<TimelineData>(key, { ...data, pages: [{ ...first, items: mergeItem(base, item) }, ...rest] });
  }
}

/** Remove an item (for example a failed optimistic note). */
export function removeTimelineItem(qc: QueryClient, subject: TimelineSubject, id: string): void {
  for (const [key, data] of qc.getQueriesData<TimelineData>({ queryKey: timelineRootKey(subject) })) {
    if (!data) continue;
    qc.setQueryData<TimelineData>(key, {
      ...data,
      pages: data.pages.map((p) => ({ ...p, items: p.items.filter((i) => i.id !== id), pinned: p.pinned.filter((i) => i.id !== id) })),
    });
  }
}

/** Flip the pinned flag everywhere and keep the pinned strip in sync. */
export function setTimelinePinned(qc: QueryClient, subject: TimelineSubject, id: string, pinned: boolean): void {
  for (const [key, data] of qc.getQueriesData<TimelineData>({ queryKey: timelineRootKey(subject) })) {
    if (!data) continue;
    let found: TimelineItem | undefined;
    const pages = data.pages.map((p) => ({
      ...p,
      items: p.items.map((i) => {
        if (i.id !== id) return i;
        found = { ...i, isPinned: pinned };
        return found;
      }),
    }));
    const first = pages[0];
    if (first) {
      const without = first.pinned.filter((i) => i.id !== id);
      first.pinned = pinned && found ? [found, ...without].slice(0, 5) : without;
    }
    qc.setQueryData<TimelineData>(key, { ...data, pages });
  }
}
