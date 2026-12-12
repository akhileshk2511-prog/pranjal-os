'use client';
// Post-visit feedback, one card per property shown. Submitting completes the visit, moves the lead to
// "Site visit done" and creates the follow-up task.
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { submitVisitFeedback } from '../actions';
import { NEXT_STEP_LABEL, type FeedbackInput } from '../schema';
import type { VisitDTO } from '../types';
import { enqueueFeedback } from './offline-queue';

type NextStep = NonNullable<FeedbackInput['nextStep']>;
type Item = { shown: boolean; interestLevel?: number; liked?: string; disliked?: string; budgetReaction?: 'within' | 'stretch' | 'over' };

const inputCls = 'h-9 w-full rounded-md border border-neutral-200 bg-white px-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';
const chip = (on: boolean) => cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-neutral-200');

export function FeedbackForm({ visit, onDone }: { visit: VisitDTO; onDone: (r: { stage: string | null; queued?: boolean }) => void }) {
  const [items, setItems] = React.useState<Record<string, Item>>(() => Object.fromEntries(visit.listings.map((l) => [l.id, { shown: true }])));
  const [nextStep, setNextStep] = React.useState<NextStep>('thinking');
  const [comments, setComments] = React.useState('');
  const [share, setShare] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const set = (id: string, p: Partial<Item>) => setItems((s) => ({ ...s, [id]: { ...s[id]!, ...p } }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const input: FeedbackInput = {
      id: visit.id,
      items: visit.listings.map((l) => ({ visitListingId: l.id, listingId: l.listingId, ...items[l.id]! })),
      nextStep,
      comments: comments || undefined,
      shareWithOwner: share,
    };
    // No signal (lifts, basements): keep the feedback on the phone and send it when the network is back.
    const saveOffline = () => {
      enqueueFeedback(input);
      setBusy(false);
      toast('Feedback saved on this phone. It will send when you are back online.');
      // No refresh here: refreshing the page with no network would replace it with the browser's offline page.
      onDone({ stage: null, queued: true });
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return saveOffline();
    let res: Awaited<ReturnType<typeof submitVisitFeedback>>;
    try {
      res = await submitVisitFeedback(input);
    } catch {
      return saveOffline();
    }
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success('Feedback saved', { description: res.data.stage ? `Lead moved to ${res.data.stage}` : res.data.followUpId ? 'Follow-up task created' : undefined });
    onDone({ stage: res.data.stage });
  };

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="visit-feedback">
      {visit.listings.map((l) => {
        const it = items[l.id]!;
        return (
          <fieldset key={l.id} className="rounded-lg border border-neutral-200 p-3">
            <legend className="px-1 text-sm font-medium">{l.title ?? 'Property'}</legend>
            <label className="mb-2 flex items-center gap-2 text-xs">
              <input type="checkbox" className="size-4 accent-brand-600" checked={it.shown} onChange={(e) => set(l.id, { shown: e.target.checked })} />
              Shown on this visit
            </label>
            {it.shown && (
              <div className="space-y-2">
                <div role="radiogroup" aria-label={`Interest in ${l.title ?? 'property'}`} className="flex items-center gap-1">
                  <span className="mr-1 text-xs text-fg-muted">Interest</span>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={it.interestLevel === n} aria-label={`${n} of 5`} onClick={() => set(l.id, { interestLevel: n })} className={cn(chip(it.interestLevel === n), 'w-8')}>
                      {n}
                    </button>
                  ))}
                </div>
                <div role="radiogroup" aria-label="Budget reaction" className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-xs text-fg-muted">Price</span>
                  {(['within', 'stretch', 'over'] as const).map((b) => (
                    <button key={b} type="button" role="radio" aria-checked={it.budgetReaction === b} onClick={() => set(l.id, { budgetReaction: b })} className={chip(it.budgetReaction === b)}>
                      {b === 'within' ? 'Within budget' : b === 'stretch' ? 'A stretch' : 'Over budget'}
                    </button>
                  ))}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input className={inputCls} aria-label="Liked" placeholder="Liked" maxLength={500} value={it.liked ?? ''} onChange={(e) => set(l.id, { liked: e.target.value })} />
                  <input className={inputCls} aria-label="Did not like" placeholder="Did not like" maxLength={500} value={it.disliked ?? ''} onChange={(e) => set(l.id, { disliked: e.target.value })} />
                </div>
              </div>
            )}
          </fieldset>
        );
      })}
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-fg-muted">Next step</legend>
        <div role="radiogroup" aria-label="Next step" className="flex flex-wrap gap-1">
          {(Object.keys(NEXT_STEP_LABEL) as NextStep[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={nextStep === k} onClick={() => setNextStep(k)} className={chip(nextStep === k)}>
              {NEXT_STEP_LABEL[k]}
            </button>
          ))}
        </div>
      </fieldset>
      <textarea className={cn(inputCls, 'h-auto py-2')} rows={3} aria-label="Comments" placeholder="Anything the team should know" value={comments} onChange={(e) => setComments(e.target.value)} maxLength={2000} />
      {visit.listings.length > 0 && (
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" className="size-4 accent-brand-600" checked={share} onChange={(e) => setShare(e.target.checked)} />
          Share a summary with the owner (no client name or number)
        </label>
      )}
      <Button type="submit" disabled={busy} className="w-full sm:w-auto" data-testid="submit-feedback">
        {busy ? 'Saving' : 'Save feedback and close visit'}
      </Button>
    </form>
  );
}
