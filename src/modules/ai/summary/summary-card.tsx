'use client';
// AI lead summary and next best action on the lead record. The answer is a draft: the agent saves it (optionally
// edited, optionally with a task) or dismisses it. Nothing is written to the lead until the agent says so.
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Sparkles, ThumbsDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { acceptLeadSummary, fetchLeadSummary, markAiOutput, summariseLead } from './actions';

export function AiSummaryCard({ leadId, canEdit }: { leadId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const key = ['ai-summary', leadId];
  const q = useQuery({ queryKey: key, queryFn: () => fetchLeadSummary(leadId), staleTime: 60_000 });
  const [busy, setBusy] = React.useState(false);
  const [edit, setEdit] = React.useState<{ id: string; text: string } | null>(null);
  const [withTask, setWithTask] = React.useState(true);
  const draft = q.data;
  const text = draft ? (edit?.id === draft.id ? edit.text : draft.output.summary) : null;

  const run = async () => {
    setBusy(true);
    const r = await summariseLead({ leadId });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    qc.setQueryData(key, r.data);
  };
  const accept = async () => {
    if (!draft) return;
    setBusy(true);
    const r = await acceptLeadSummary({ id: draft.id, summary: text ?? undefined, createTask: withTask });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    toast.success(r.data.taskId ? 'Summary saved and task added' : 'Summary saved');
    qc.setQueryData(key, { ...draft, status: 'accepted' as const });
    void qc.invalidateQueries({ queryKey: ['lead', leadId] });
  };
  const dismiss = async () => {
    if (!draft) return;
    const r = await markAiOutput({ id: draft.id, status: 'rejected' });
    if (!r.ok) return void toast.error(r.error);
    qc.setQueryData(key, null);
  };

  return (
    <section className="border-b border-neutral-100 px-4 py-3" data-testid="ai-summary">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1 text-caption font-semibold uppercase tracking-wide text-fg-muted">
          <Sparkles className="size-3" aria-hidden /> AI summary
        </h3>
        <button type="button" className="text-xs text-fg-muted hover:text-fg disabled:opacity-50" onClick={() => void run()} disabled={busy} data-testid="ai-summary-run">
          {busy ? 'Thinking' : draft ? 'Refresh' : 'Summarise'}
        </button>
      </div>
      {q.isPending ? (
        <div className="h-12 animate-pulse rounded bg-neutral-100" />
      ) : !draft ? (
        <p className="text-xs text-fg-muted">Get a short summary and the next best step for this lead.</p>
      ) : (
        <div className="space-y-2 text-sm">
          {draft.status === 'draft' && canEdit ? (
            <textarea
              className="w-full rounded-md border border-neutral-200 p-2 text-sm"
              rows={4}
              value={text ?? ''}
              onChange={(e) => draft && setEdit({ id: draft.id, text: e.target.value })}
              aria-label="AI summary draft"
            />
          ) : (
            <p data-testid="ai-summary-text">{draft.output.summary}</p>
          )}
          {draft.output.facts.length ? (
            <ul className="flex flex-wrap gap-1">
              {draft.output.facts.map((f) => (
                <li key={f} className="rounded bg-neutral-50 px-1.5 py-0.5 text-xs text-fg-muted">{f}</li>
              ))}
            </ul>
          ) : null}
          <div className="rounded-md bg-brand-50/60 p-2" data-testid="ai-next-action">
            <p className="text-xs font-semibold">Next: {draft.output.nextAction.title}</p>
            <p className="text-xs text-fg-muted">{draft.output.nextAction.why}</p>
          </div>
          {draft.status === 'draft' && canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => void accept()} disabled={busy} data-testid="ai-summary-accept">Save to lead</Button>
              <label className="inline-flex items-center gap-1 text-xs text-fg-muted">
                <input type="checkbox" checked={withTask} onChange={(e) => setWithTask(e.target.checked)} /> Add as task
              </label>
              <button type="button" className="ml-auto text-fg-muted hover:text-fg" onClick={() => void dismiss()} aria-label="Dismiss AI summary">
                <ThumbsDown className="size-3.5" aria-hidden />
              </button>
            </div>
          ) : (
            <p className="text-xs text-fg-muted">{draft.status === 'draft' ? 'Draft' : 'Saved to the lead'}{draft.provider === 'mock' ? ' · offline AI (test mode)' : ''}</p>
          )}
        </div>
      )}
    </section>
  );
}
