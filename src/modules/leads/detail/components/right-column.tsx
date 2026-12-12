'use client';
// Right column: requirement, matched listings, collaborators, and placeholders for deals and visits.
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { MatchesPanel } from '@/modules/matching/components';
import { AiSummaryCard } from '@/modules/ai/summary/summary-card';
import { setCollaborator } from '../actions';
import type { LeadRecord } from '../types';
import { Section } from './left-column';
import { RequirementCard } from './requirement-card';
import { patchLead } from './use-lead';

export function CollaboratorsCard({ lead }: { lead: LeadRecord }) {
  const qc = useQueryClient();
  const [q, setQ] = React.useState('');
  const ids = new Set(lead.collaborators.map((c) => c.id));
  const candidates = lead.mentionUsers
    .filter((u) => !ids.has(u.id) && u.id !== lead.owner?.id && u.fullName.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 30);
  const toggle = async (user: { id: string; name: string }, add: boolean) => {
    const prev = patchLead(qc, lead.id, (r) => ({
      ...r,
      collaborators: add ? [...r.collaborators, user] : r.collaborators.filter((c) => c.id !== user.id),
    }));
    const res = await setCollaborator({ leadId: lead.id, userId: user.id, add });
    if (!res.ok) {
      if (prev) patchLead(qc, lead.id, () => prev);
      toast.error(res.error);
    }
  };
  return (
    <Section
      title="Collaborators"
      action={lead.canEdit ? (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-fg"><Plus className="size-3" aria-hidden /> Add</button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-60 p-2">
            <input autoFocus className="mb-2 h-8 w-full rounded-md border border-neutral-200 px-2 text-sm" placeholder="Search team" value={q} onChange={(e) => setQ(e.target.value)} />
            <ul className="max-h-56 overflow-auto">
              {candidates.map((u) => (
                <li key={u.id}>
                  <button type="button" className="w-full rounded px-2 py-1 text-left text-sm hover:bg-neutral-50" onClick={() => void toggle({ id: u.id, name: u.fullName }, true)}>
                    {u.fullName}
                  </button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      ) : null}
    >
      {lead.collaborators.length === 0 ? (
        <p className="text-xs text-fg-muted">Only the owner works this lead.</p>
      ) : (
        <ul className="flex flex-wrap gap-1">
          {lead.collaborators.map((c) => (
            <li key={c.id} className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-xs">
              {c.name}
              {lead.canEdit && (
                <button type="button" aria-label={`Remove ${c.name}`} onClick={() => void toggle(c, false)}><X className="size-3" aria-hidden /></button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function RightColumn({ lead, tasksSlot }: { lead: LeadRecord; tasksSlot?: React.ReactNode }) {
  return (
    <div>
      <AiSummaryCard leadId={lead.id} canEdit={lead.canEdit} />
      <RequirementCard lead={lead} />
      <div id="lead-matches" className="scroll-mt-16 border-b border-neutral-100 px-4 py-3">
        <MatchesPanel requirementId={lead.id} />
      </div>
      {tasksSlot && <Section title="Tasks">{tasksSlot}</Section>}
      <CollaboratorsCard lead={lead} />
      <Section title="Visits">
        <p className="text-xs text-fg-muted">
          {lead.visitsCount > 0 ? `${lead.visitsCount} visit${lead.visitsCount === 1 ? '' : 's'} done.` : 'No visits yet.'} Booked visits show in the timeline.
        </p>
      </Section>
      <Section title="Deals">
        <p className="text-xs text-fg-muted">Offers and deals for this lead will appear here.</p>
      </Section>
    </div>
  );
}
