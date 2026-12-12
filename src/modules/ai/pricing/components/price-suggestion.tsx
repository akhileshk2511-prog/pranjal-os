'use client';
// "Suggest a price" for a listing: comparables and a short explanation. A suggestion only; nothing is saved to the
// listing until the agent edits the price themselves.
import { useState, useTransition } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatINRCompact } from '@/lib/format';
import { suggestPriceAction } from '../actions';
import type { PriceSuggestion } from '../compute';

type Result = { suggestion: PriceSuggestion | null; explanation: string; listingCode: string } | null;

export function PriceSuggestionBox({ listing }: { listing: string }) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<Result | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const run = () =>
    start(async () => {
      setErr(null);
      const r = await suggestPriceAction({ listing });
      if (!r.ok) setErr(r.error);
      else setRes(r.data);
    });
  const s = res?.suggestion;
  const per = s?.monthly ? '/month' : '';
  return (
    <div className="grid gap-2 rounded-lg border border-border p-3" data-testid="price-suggestion">
      <div className="flex items-center justify-between gap-2">
        <span className="text-ui font-medium">Price check</span>
        <Button size="sm" variant="secondary" onClick={run} disabled={pending} data-testid="price-suggest">
          {pending ? 'Checking' : res === undefined ? 'Suggest a price' : 'Check again'}
        </Button>
      </div>
      {err ? <p className="text-caption text-danger-text">{err}</p> : null}
      {res === null ? <p className="text-caption text-fg-muted">Listing not found.</p> : null}
      {res && !s ? <p className="text-caption text-fg-muted">{res.explanation}</p> : null}
      {s ? (
        <div className="grid gap-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-h5 font-semibold" data-testid="price-suggested">{formatINRCompact(s.suggestedPaise)}{per}</span>
            <span className="text-caption text-fg-muted">range {formatINRCompact(s.lowPaise)} to {formatINRCompact(s.highPaise)}{per}</span>
            <Badge variant={s.confidence === 'high' ? 'success' : s.confidence === 'medium' ? 'info' : 'warning'}>{s.confidence} confidence</Badge>
          </div>
          <p className="text-caption text-fg-muted" data-testid="price-explanation">{res?.explanation}</p>
          <p className="text-caption text-fg-muted">Based on {s.compsUsed} comparables: {s.comps.slice(0, 5).map((c) => c.code).join(', ')}{s.comps.length > 5 ? ' and more' : ''}.</p>
        </div>
      ) : null}
    </div>
  );
}
