'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { setLeaseStatus, setRenewalStatus } from '../actions';
import type { LeaseStatus, RenewalStatus } from '../service';

export function LeaseActions({ id, status, renewalStatus, canEdit }: { id: string; status: LeaseStatus; renewalStatus: RenewalStatus; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!canEdit) return null;
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(done);
        router.refresh();
      }
    });
  const running = status === 'active' || status === 'notice_period';
  return (
    <div className="flex flex-wrap gap-2" data-testid="lease-actions">
      {status === 'draft' && (
        <Button size="sm" disabled={pending} onClick={() => run(() => setLeaseStatus({ id, status: 'active' }), 'Lease activated')}>Activate</Button>
      )}
      {running && (renewalStatus === 'not_due' || renewalStatus.startsWith('due_')) && (
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => setRenewalStatus({ id, renewalStatus: 'in_negotiation' }), 'Renewal talks started')}>Start renewal talks</Button>
      )}
      {running && renewalStatus !== 'not_renewing' && renewalStatus !== 'renewed' && (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setRenewalStatus({ id, renewalStatus: 'not_renewing' }), 'Marked as not renewing')}>Not renewing</Button>
      )}
      {status === 'active' && (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setLeaseStatus({ id, status: 'notice_period' }), 'Notice recorded')}>Notice served</Button>
      )}
      {status === 'notice_period' && (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setLeaseStatus({ id, status: 'active' }), 'Notice withdrawn')}>Withdraw notice</Button>
      )}
      {(running || status === 'draft') && (
        <Button size="sm" variant="ghost" className="text-danger-text" disabled={pending} onClick={() => run(() => setLeaseStatus({ id, status: 'terminated' }), 'Lease terminated')}>Terminate</Button>
      )}
    </div>
  );
}
