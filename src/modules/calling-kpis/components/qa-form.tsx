'use client';
// Score a call against the QA checklist. Number keys are avoided here: plain inputs, Tab between them.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { saveScorecard } from '../qa-actions';
import { QA_CHECKLIST, qaBand, scoreTotal, type QaScore } from '../qa';

export function QaForm({ callId, initial, initialComments }: { callId: string; initial: QaScore[] | null; initialComments: string | null }) {
  const router = useRouter();
  const [scores, setScores] = React.useState<QaScore[]>(() =>
    QA_CHECKLIST.map((c) => {
      const prev = initial?.find((s) => s.criterion === c.label);
      return { criterion: c.label, max: c.max, score: prev?.score ?? 0, note: prev?.note ?? '' };
    }),
  );
  const [comments, setComments] = React.useState(initialComments ?? '');
  const [pending, start] = React.useTransition();
  const total = scoreTotal(scores);
  const band = qaBand(total);

  const set = (i: number, patch: Partial<QaScore>) => setScores((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <form
      aria-label="QA scorecard"
      className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveScorecard({ callId, scores: scores.map((s) => ({ ...s, note: s.note || undefined })), comments: comments || null });
          if (!r.ok) toast.error(r.error);
          else {
            toast.success(`Scorecard saved: ${r.data.total}%`);
            router.push('/app/calls/qa?tab=scored');
          }
        });
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-h4 font-semibold">Scorecard</h2>
        <span className="flex items-center gap-2">
          <span className="text-h3 font-semibold tabular-nums" data-testid="qa-total">
            {total}%
          </span>
          <Badge variant={band.tone}>{band.label}</Badge>
        </span>
      </div>
      <ol className="flex flex-col gap-3">
        {QA_CHECKLIST.map((c, i) => (
          <li key={c.key} className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <div>
              <p className="text-ui font-medium">{c.label}</p>
              <p className="text-caption text-fg-muted">{c.hint}</p>
              <input
                aria-label={`Note on ${c.label}`}
                value={scores[i]!.note ?? ''}
                onChange={(e) => set(i, { note: e.target.value })}
                placeholder="Optional note"
                className="mt-1 h-8 w-full rounded-sm border border-border bg-surface px-2 text-ui"
              />
            </div>
            <label className="flex items-center gap-2 text-ui">
              <input
                type="range"
                min={0}
                max={c.max}
                value={scores[i]!.score}
                onChange={(e) => set(i, { score: Number(e.target.value) })}
                aria-label={`${c.label} score`}
              />
              <span className="w-12 text-right tabular-nums">
                {scores[i]!.score}/{c.max}
              </span>
            </label>
          </li>
        ))}
      </ol>
      <label className="flex flex-col gap-1 text-ui">
        <span className="text-caption text-fg-muted">Coaching comments</span>
        <textarea value={comments} onChange={(e) => setComments(e.target.value)} rows={3} className="rounded-sm border border-border bg-surface px-2 py-1" />
      </label>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving' : 'Save scorecard'}
        </Button>
      </div>
    </form>
  );
}
