'use client';
import { Button } from '@/components/ui/button';
import { useRun } from '@/modules/bookings/components/bits';
import { setPartnerStatus } from '../actions';
import { nextStatuses, type PartnerStatus } from '../rules';

const VERB: Record<PartnerStatus, string> = {
  invited: 'Mark invited',
  kyc_pending: 'Ask for KYC',
  active: 'Approve',
  suspended: 'Suspend',
};

export function PartnerStatusActions({ id, status }: { id: string; status: PartnerStatus }) {
  const { run, pending } = useRun();
  return (
    <div className="flex flex-wrap gap-2" data-testid="partner-status-actions">
      {nextStatuses(status).map((to) => (
        <Button
          key={to}
          size="sm"
          variant={to === 'suspended' ? 'secondary' : 'primary'}
          disabled={pending}
          onClick={() => run(() => setPartnerStatus({ id, status: to }), to === 'active' ? 'Partner approved' : 'Status updated')}
          data-testid={`partner-to-${to}`}
        >
          {status === 'suspended' && to === 'active' ? 'Reinstate' : VERB[to]}
        </Button>
      ))}
    </div>
  );
}
