// TanStack Query keys and prefetch for the lead record. Client safe.
import type { QueryClient } from '@tanstack/react-query';
import { fetchTimeline } from '@/modules/timeline/actions';
import { timelineKey } from '@/modules/timeline/keys';
import type { TimelinePage } from '@/modules/timeline/types';
import { fetchLeadRecord } from './actions';

export const leadKeys = {
  all: ['lead'] as const,
  record: (id: string) => ['lead', 'record', id] as const,
};

/** Warm the cache on row hover or focus so the panel opens instantly. Safe to call repeatedly. */
export function prefetchLead(qc: QueryClient, id: string): void {
  void qc.prefetchQuery({ queryKey: leadKeys.record(id), queryFn: () => fetchLeadRecord(id), staleTime: 30_000 });
  void qc.prefetchInfiniteQuery({
    queryKey: timelineKey({ type: 'lead', id }, 'all'),
    queryFn: ({ pageParam }: { pageParam: string | null }) => fetchTimeline({ subject: { type: 'lead', id }, filter: 'all', cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: TimelinePage) => last.nextCursor,
    staleTime: 30_000,
  });
}
