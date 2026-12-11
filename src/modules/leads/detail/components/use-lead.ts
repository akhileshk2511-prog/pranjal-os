'use client';
// Cached lead record with realtime refresh. Opens instantly from a prefetch (prefetchLead) or server-seeded data.
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRealtime } from '@/lib/realtime/client';
import { timelineRootKey } from '@/modules/timeline/keys';
import { LEAD_UPDATED_EVENT, TIMELINE_EVENT } from '@/modules/timeline/types';
import { fetchLeadRecord } from '../actions';
import { leadKeys } from '../keys';
import type { LeadRecord } from '../types';

export function useLead(leadId: string, initial?: LeadRecord | null) {
  const qc = useQueryClient();
  const [seededAt] = React.useState(() => Date.now());
  const q = useQuery({
    queryKey: leadKeys.record(leadId),
    queryFn: () => fetchLeadRecord(leadId),
    staleTime: 30_000,
    ...(initial ? { initialData: initial, initialDataUpdatedAt: seededAt } : {}),
  });
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    // Coalesce bursts (requirement autosave, score job, stage move) into one refetch.
    timer.current = setTimeout(() => void qc.invalidateQueries({ queryKey: leadKeys.record(leadId) }), 400);
  }, [qc, leadId]);
  React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useRealtime(`lead:${leadId}`, (e) => {
    if (e.event === 'lead.moved') void qc.invalidateQueries({ queryKey: timelineRootKey({ type: 'lead', id: leadId }) });
    if (e.event === LEAD_UPDATED_EVENT || e.event === 'lead.moved' || e.event === 'lead.assigned') refresh();
    else if (e.event === TIMELINE_EVENT) {
      const d = e.data as { type?: string };
      if (d.type === 'visit' || d.type === 'call' || d.type === 'task') refresh();
    }
  });
  return q;
}

/** Patch the cached record (optimistic edits). Returns the previous record for rollback. */
export function patchLead(qc: ReturnType<typeof useQueryClient>, leadId: string, fn: (r: LeadRecord) => LeadRecord): LeadRecord | undefined {
  const prev = qc.getQueryData<LeadRecord | null>(leadKeys.record(leadId)) ?? undefined;
  if (prev) qc.setQueryData<LeadRecord | null>(leadKeys.record(leadId), fn(prev));
  return prev;
}
