import { Badge } from '@/components/ui/badge';
import { RENEWAL_LABEL, STATUS_LABEL, type LeaseStatus, type RenewalStatus } from '../service';

const STATUS_VARIANT: Record<LeaseStatus, 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand'> = {
  draft: 'neutral',
  active: 'success',
  notice_period: 'warning',
  expired: 'danger',
  renewed: 'info',
  terminated: 'neutral',
};

const RENEWAL_VARIANT: Record<RenewalStatus, 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand'> = {
  not_due: 'neutral',
  due_90: 'info',
  due_60: 'warning',
  due_30: 'danger',
  in_negotiation: 'brand',
  renewed: 'success',
  not_renewing: 'neutral',
};

export function LeaseStatusBadge({ status }: { status: LeaseStatus }) {
  return <Badge variant={STATUS_VARIANT[status]} data-testid="lease-status">{STATUS_LABEL[status]}</Badge>;
}

export function RenewalBadge({ status }: { status: RenewalStatus }) {
  if (status === 'not_due') return null;
  return <Badge variant={RENEWAL_VARIANT[status]} data-testid="renewal-status">{RENEWAL_LABEL[status]}</Badge>;
}
