'use client';
// Tenant answers the renewal question: renew on the draft terms, or plan to move out.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { answerRenewal } from '../actions';

export function RenewalAnswer({ leaseId, canRenew }: { leaseId: string; canRenew: boolean }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [note, setNote] = React.useState('');
  const [confirmMove, setConfirmMove] = React.useState(false);

  function send(answer: 'renew' | 'move_out') {
    start(async () => {
      const r = await answerRenewal(leaseId, answer, note || undefined);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(answer === 'renew' ? 'Thanks. Your agent will share the renewal terms.' : 'Noted. Your agent will plan the move-out with you.');
      router.refresh();
    });
  }

  return (
    <div className="space-y-2" data-testid="renewal-answer">
      <Textarea rows={2} maxLength={500} placeholder="Anything we should know (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note for your agent" />
      <div className="flex flex-wrap gap-2">
        {canRenew ? (
          <Button onClick={() => send('renew')} disabled={pending} data-testid="renew-yes">
            I want to renew
          </Button>
        ) : null}
        {confirmMove ? (
          <Button variant="danger" onClick={() => send('move_out')} disabled={pending} data-testid="move-out-confirm">
            Yes, I will move out
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => setConfirmMove(true)} disabled={pending} data-testid="move-out">
            I plan to move out
          </Button>
        )}
      </div>
    </div>
  );
}
