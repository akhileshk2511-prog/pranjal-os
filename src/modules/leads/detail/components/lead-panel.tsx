'use client';
// <LeadPanel leadId initial? />: the lead record inside C1's list DetailPanel (tabs layout).
// Opens instantly when the list called prefetchLead(queryClient, id) on row hover or focus.
import * as React from 'react';
import { useLead } from './use-lead';
import { LeadRecordView } from './lead-record';
import type { LeadRecord } from '../types';

export function LeadPanel({
  leadId,
  initial,
  onNavigate,
  tasksSlot,
}: {
  leadId: string;
  initial?: LeadRecord | null;
  onNavigate?: (id: string) => void;
  tasksSlot?: React.ReactNode;
}) {
  const q = useLead(leadId, initial);
  if (q.data) return <LeadRecordView lead={q.data} layout="panel" onNavigate={onNavigate} tasksSlot={tasksSlot} />;
  if (q.isPending) return <LeadRecordSkeleton />;
  return <p className="p-6 text-sm text-fg-muted">This lead is not available. It may have been merged, deleted or reassigned.</p>;
}

export function LeadRecordSkeleton() {
  return (
    <div className="space-y-4 p-4" aria-busy="true" data-testid="lead-record-skeleton">
      <div className="h-6 w-1/2 animate-pulse rounded bg-neutral-100" />
      <div className="h-4 w-1/3 animate-pulse rounded bg-neutral-100" />
      <div className="grid grid-cols-4 gap-2">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded bg-neutral-100" />)}
      </div>
      {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-neutral-100" />)}
    </div>
  );
}
