import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { PortalSkeleton } from '@/modules/portal/shell/portal-shell';
import { RepairForm } from '@/modules/portal/tenant/components/repair-form';
import { Empty, SectionTitle, TenantFrame } from '@/modules/portal/tenant/frame';
import { tenantLeases, tenantRepairs } from '@/modules/portal/tenant/queries';

export const metadata = { title: 'Repairs' };

const DONE = new Set(['resolved', 'closed', 'rejected']);

async function Body() {
  const s = await requirePortalSession(['tenant', 'buyer']);
  const [leases, repairs] = await Promise.all([tenantLeases(s), tenantRepairs(s)]);
  const running = leases.filter((l) => l.status === 'active' || l.status === 'notice_period');
  return (
    <TenantFrame session={s} active="/portal/tenant/repairs">
      <h1 className="mb-4 font-display text-h2 font-bold">Repairs</h1>
      {running.length ? (
        <RepairForm leases={running.map((l) => ({ id: l.id, label: `${l.title} (${l.code})` }))} />
      ) : (
        <Empty testId="repairs-no-lease">Repairs can be raised once you have a running lease with us.</Empty>
      )}
      <SectionTitle>Your requests</SectionTitle>
      {repairs.length ? (
        <ul className="space-y-2" data-testid="repair-list">
          {repairs.map((r) => (
            <li key={r.id} className="rounded-md border border-border bg-surface p-3 text-ui" data-testid="repair-row" data-ref={r.ref}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{r.title}</div>
                  <div className="text-caption text-fg-muted">
                    {r.ref}, raised {formatDate(r.createdAt)}
                    {r.raisedByMe ? '' : ' by our team'}
                    {r.resolvedAt ? `, fixed ${formatDate(r.resolvedAt)}` : ''}
                  </div>
                </div>
                <Badge variant={DONE.has(r.status) ? (r.status === 'rejected' ? 'neutral' : 'success') : r.priority === 'urgent' ? 'danger' : 'brand'}>{r.statusLabel}</Badge>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty testId="repair-empty">No repair requests yet.</Empty>
      )}
    </TenantFrame>
  );
}

export default function RepairsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body />
    </Suspense>
  );
}
