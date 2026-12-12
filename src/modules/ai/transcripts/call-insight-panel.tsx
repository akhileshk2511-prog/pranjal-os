'use client';
// AI call insight on the call review page: summary, sentiment, AI QA score and the requirement the client stated,
// which the agent can apply to the lead in one click.
import * as React from 'react';
import { toast } from 'sonner';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { applyCallRequirement, transcribeCall } from './actions';
import { QA_MAX } from './logic';
import type { CallInsight } from './service';

const SENTIMENT: Record<CallInsight['sentiment'], string> = { positive: 'Positive', neutral: 'Neutral', negative: 'Negative', mixed: 'Mixed' };

function describe(x: NonNullable<CallInsight['suggestion']>): string {
  const parts: string[] = [];
  if (x.bhk) parts.push(`${x.bhk} BHK`);
  if (x.budgetLakh) parts.push(x.budgetLakh >= 100 ? `budget ${(x.budgetLakh / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr` : `budget ${x.budgetLakh} L`);
  if (x.rentThousand) parts.push(`rent ₹${(x.rentThousand * 1000).toLocaleString('en-IN')} a month`);
  if (x.areas.length) parts.push(x.areas.join(', '));
  return parts.join(', ');
}

export function CallInsightPanel({ callId, initial }: { callId: string; initial: CallInsight | null }) {
  const [insight, setInsight] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);

  const run = async (force: boolean) => {
    setBusy(true);
    const r = await transcribeCall({ callId, force });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setInsight(r.data);
    toast.success('Call analysed');
  };
  const review = async (apply: boolean) => {
    if (!insight?.suggestionId) return;
    setBusy(true);
    const r = await applyCallRequirement({ id: insight.suggestionId, apply });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setInsight({ ...insight, suggestionStatus: apply ? 'accepted' : 'rejected' });
    if (apply) toast.success(r.data.fields.length ? 'Lead requirement updated' : 'Nothing new to apply');
  };

  return (
    <section aria-label="AI call insight" className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4" data-testid="call-insight">
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1 text-ui font-semibold">
          <Sparkles className="size-4" aria-hidden /> AI insight
        </h2>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(!!insight)} data-testid="call-insight-run">
          {busy ? 'Working' : insight ? 'Run again' : 'Transcribe and analyse'}
        </Button>
      </div>
      {!insight ? (
        <p className="text-ui text-fg-muted">No transcript yet. Calls with a recording are analysed automatically a few seconds after they end.</p>
      ) : (
        <>
          <p className="text-ui" data-testid="call-insight-summary">{insight.summary}</p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-ui">
            <dt className="text-fg-muted">Sentiment</dt>
            <dd data-testid="call-insight-sentiment">{SENTIMENT[insight.sentiment]}</dd>
            <dt className="text-fg-muted">AI QA score</dt>
            <dd className="tabular-nums" data-testid="call-insight-qa">
              {insight.qaTotal} / {QA_MAX}
            </dd>
            <dt className="text-fg-muted">Next step</dt>
            <dd>{insight.nextStep || 'Not clear'}</dd>
          </dl>
          {insight.keywords.length ? (
            <ul className="flex flex-wrap gap-1">
              {insight.keywords.map((k) => (
                <li key={k} className="rounded bg-neutral-50 px-1.5 py-0.5 text-caption text-fg-muted">{k}</li>
              ))}
            </ul>
          ) : null}
          {insight.suggestion && insight.suggestionId ? (
            <div className="rounded-md bg-brand-50/60 p-2" data-testid="call-insight-suggestion">
              <p className="text-caption text-fg-muted">The client said on the call</p>
              <p className="text-ui">{describe(insight.suggestion)}</p>
              {insight.suggestionStatus === 'draft' ? (
                <div className="mt-2 flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void review(true)} data-testid="call-insight-apply">Update the lead</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void review(false)}>Ignore</Button>
                </div>
              ) : (
                <p className="mt-1 text-caption text-fg-muted">{insight.suggestionStatus === 'accepted' ? 'Applied to the lead' : 'Ignored'}</p>
              )}
            </div>
          ) : null}
          <p className="text-caption text-fg-muted">AI output, check before relying on it{insight.provider === 'mock' ? '. Offline AI (test mode).' : '.'}</p>
        </>
      )}
    </section>
  );
}
