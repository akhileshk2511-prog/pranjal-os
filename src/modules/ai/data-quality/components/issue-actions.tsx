'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { dismissIssue, fixPhone } from '../actions';

export function IssueActions({ issueKey, fixContactId, fixLabel }: { issueKey: string; fixContactId?: string; fixLabel?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        toast.error(r.error ?? 'Something went wrong');
        return;
      }
      toast.success(done);
      router.refresh();
    });
  return (
    <div className="flex shrink-0 gap-2">
      {fixContactId ? (
        <Button size="sm" disabled={pending} onClick={() => run(() => fixPhone({ contactId: fixContactId }), 'Number tidied')} data-testid="dq-fix">
          {fixLabel ?? 'Fix'}
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => dismissIssue({ key: issueKey }), 'Dismissed')} data-testid="dq-dismiss">
        Dismiss
      </Button>
    </div>
  );
}
