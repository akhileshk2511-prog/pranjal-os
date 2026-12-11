'use client';
// Full-page lead record. Previous/next swaps the record from the query cache and updates the URL
// with history.pushState, so moving through the list never waits for a server render.
import * as React from 'react';
import { LeadRecordSkeleton } from './lead-panel';
import { LeadRecordView } from './lead-record';
import { useLead } from './use-lead';
import type { LeadRecord } from '../types';

export function LeadPageClient({ initial, tasksSlot }: { initial: LeadRecord; tasksSlot?: React.ReactNode }) {
  const [id, setId] = React.useState(initial.id);
  // A server navigation to another lead replaces the seed: adopt it during render (no effect round trip).
  const [seedId, setSeedId] = React.useState(initial.id);
  if (seedId !== initial.id) {
    setSeedId(initial.id);
    setId(initial.id);
  }
  React.useEffect(() => {
    const onPop = () => {
      const m = /\/app\/leads\/([^/?#]+)/.exec(window.location.pathname);
      if (m?.[1]) setId(m[1]);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const q = useLead(id, id === initial.id ? initial : undefined);
  const navigate = React.useCallback((next: string) => {
    window.history.pushState(null, '', `/app/leads/${next}`);
    setId(next);
  }, []);
  if (q.data) return <LeadRecordView lead={q.data} layout="page" onNavigate={navigate} tasksSlot={id === initial.id ? tasksSlot : undefined} />;
  if (q.isPending) return <LeadRecordSkeleton />;
  return <p className="p-6 text-sm text-fg-muted">This lead is not available. It may have been merged, deleted or reassigned.</p>;
}
