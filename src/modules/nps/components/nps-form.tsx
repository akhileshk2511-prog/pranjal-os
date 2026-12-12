'use client';
// The 0 to 10 question on the public survey page. Big tap targets for phones.
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { submitNps } from '../public-actions';

export function NpsForm({ token }: { token: string }) {
  const [score, setScore] = React.useState<number | null>(null);
  const [comment, setComment] = React.useState('');
  const [state, setState] = React.useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = React.useState<string | null>(null);
  if (state === 'done') {
    return (
      <div className="space-y-1" data-testid="nps-thanks" role="status">
        <h2 className="font-display text-h3 font-bold">Thank you</h2>
        <p className="text-sm text-fg-muted">Your answer helps us look after the next family better.</p>
      </div>
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (score == null) {
          setError('Please pick a number');
          return;
        }
        setState('sending');
        const r = await submitNps({ token, score, comment: comment.trim() || null });
        if (r.ok) setState('done');
        else {
          setError(r.error);
          setState('idle');
        }
      }}
    >
      <fieldset>
        <legend className="mb-2 text-sm">How likely are you to recommend us to a friend or family member?</legend>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-11" role="radiogroup" aria-label="Score from 0 to 10">
          {Array.from({ length: 11 }, (_, n) => (
            <button key={n} type="button" role="radio" aria-checked={score === n} data-score={n} onClick={() => { setScore(n); setError(null); }}
              className={cn('h-11 rounded-md border text-base font-medium tabular-nums transition-colors', score === n ? 'border-primary bg-primary text-primary-fg' : 'border-neutral-300 bg-white hover:border-primary')}>
              {n}
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-fg-muted"><span>Not likely</span><span>Very likely</span></div>
      </fieldset>
      <div className="space-y-1">
        <label htmlFor="nps-comment" className="text-sm">Anything we could do better? (optional)</label>
        <Textarea id="nps-comment" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      {error ? <p className="text-sm text-danger-text" role="alert">{error}</p> : null}
      <Button type="submit" className="w-full" disabled={state === 'sending'}>Send</Button>
    </form>
  );
}
