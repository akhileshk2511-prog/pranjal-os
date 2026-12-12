'use client';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useRun } from '@/modules/bookings/components/bits';
import { requestGoogleReview, setGoogleReviewLink } from '../actions';

export function GoogleReviewLinkForm({ initial }: { initial: string | null }) {
  const { run, pending } = useRun();
  const [url, setUrl] = React.useState(initial ?? '');
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      data-testid="review-link-form"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setGoogleReviewLink({ url }), url ? 'Google review link saved' : 'Google review link removed');
      }}
    >
      <div className="grid min-w-64 flex-1 gap-1">
        <Label htmlFor="rv-link">Google review link</Label>
        <Input id="rv-link" type="url" placeholder="https://g.page/r/..." value={url} onChange={(e) => setUrl(e.target.value)} />
      </div>
      <Button size="sm" type="submit" disabled={pending}>Save link</Button>
    </form>
  );
}

export function AskReviewButton({ feedbackId, disabled }: { feedbackId: string; disabled?: boolean }) {
  const { run, pending } = useRun();
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={pending || disabled}
      onClick={() => run(() => requestGoogleReview({ feedbackId }), 'Review request sent on WhatsApp')}
      data-testid="ask-review"
    >
      Ask on WhatsApp
    </Button>
  );
}
