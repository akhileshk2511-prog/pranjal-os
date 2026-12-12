import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatINR } from '@/lib/format';
import { EVENT_LABEL } from '@/modules/deposits/service';
import { requirePortalSession } from '@/modules/portal/auth';
import { OWNER_NAV } from '@/modules/portal/owner/nav';
import { getOwnerLeases } from '@/modules/portal/owner/queries';
import { PortalShell, PortalSkeleton } from '@/modules/portal/shell/portal-shell';

export const metadata = { title: 'Lease' };

const LEASE_STATUS: Record<string, string> = { active: 'Running', notice_period: 'Notice period', expired: 'Ended', renewed: 'Renewed', terminated: 'Ended early', draft: 'Draft' };
const RENEWAL: Record<string, string> = {
  not_due: '', due_90: 'Renewal due in about 3 months', due_60: 'Renewal due in about 2 months', due_30: 'Renewal due within a month',
  in_negotiation: 'Renewal being discussed', renewed: 'Renewed', not_renewing: 'Not renewing',
};
const RENT_STATUS: Record<string, string> = { upcoming: 'Upcoming', due: 'Due', paid: 'Paid', partial: 'Part paid', overdue: 'Overdue', waived: 'Waived' };

function Money({ label, paise, testId }: { label: string; paise: number; testId?: string }) {
  return (
    <div className="rounded-sm bg-neutral-50 p-2" data-testid={testId}>
      <div className="text-caption text-fg-muted">{label}</div>
      <div className="font-medium tabular-nums">{formatINR(paise)}</div>
    </div>
  );
}

async function Body() {
  const s = await requirePortalSession('owner');
  const leases = await getOwnerLeases(s);
  return (
    <PortalShell session={s} nav={OWNER_NAV} active="/portal/owner/lease">
      <h1 className="mb-4 font-display text-h2 font-bold">Lease, rent and deposit</h1>
      {leases.length ? (
        <div className="space-y-4">
          {leases.map((l) => (
            <article key={l.id} className="rounded-md border border-border bg-surface p-4" data-testid="owner-lease" data-code={l.code}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-h4 font-bold">{l.place ?? l.code}</h2>
                  <div className="text-caption text-fg-muted">
                    {l.code}
                    {l.tenants.length ? ` · Tenant: ${l.tenants.join(', ')}` : ''}
                  </div>
                </div>
                <Badge variant={l.status === 'active' ? 'success' : l.status === 'notice_period' ? 'warning' : 'neutral'}>{LEASE_STATUS[l.status] ?? l.status}</Badge>
              </div>
              <div className="mt-2 text-ui">
                {formatDate(l.startDate)} to {formatDate(l.endDate)} · {formatINR(l.rentPaiseMonthly)} a month
              </div>
              {RENEWAL[l.renewalStatus] ? <div className="mt-1 text-ui text-warning-text">{RENEWAL[l.renewalStatus]}</div> : null}

              <h3 className="mt-4 mb-1 text-ui font-medium">Rent</h3>
              <ul className="divide-y divide-border rounded-sm border border-border text-ui" data-testid="owner-rent">
                {l.schedule.map((r) => (
                  <li key={r.dueDate} className="flex items-center justify-between px-3 py-2 tabular-nums">
                    <span>{formatDate(r.dueDate)}</span>
                    <span>{formatINR(r.amountPaise)}</span>
                    <Badge variant={r.status === 'paid' ? 'success' : r.status === 'overdue' ? 'danger' : 'neutral'}>{RENT_STATUS[r.status] ?? r.status}</Badge>
                  </li>
                ))}
              </ul>

              <h3 className="mt-4 mb-1 text-ui font-medium">Security deposit statement</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="owner-deposit">
                <Money label="Agreed" paise={l.deposit.agreedPaise} />
                <Money label="Received" paise={l.deposit.receivedPaise} testId="owner-deposit-received" />
                <Money label="Held by you" paise={l.deposit.heldByLandlordPaise} />
                <Money label="Held by us" paise={l.deposit.heldByUsPaise} />
              </div>
              {l.ledger.length ? (
                <ul className="mt-2 divide-y divide-border rounded-sm border border-border text-ui" data-testid="owner-ledger">
                  {l.ledger.map((g) => (
                    <li key={g.entryGroupId} className="flex items-start justify-between gap-3 px-3 py-2">
                      <div>
                        <div>{EVENT_LABEL[g.event] ?? g.event}</div>
                        <div className="text-caption text-fg-muted">
                          {g.receiptNo} · {formatDate(g.occurredAt)}
                          {g.reference ? ` · Ref ${g.reference}` : ''}
                          {g.hasProof ? ' · Proof on file' : ''}
                        </div>
                      </div>
                      <span className="font-medium tabular-nums">{formatINR(g.amountPaise)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-ui text-fg-muted">Nothing on the deposit ledger yet.</p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-ui text-fg-muted">No lease yet. When your property is let through us, the agreement, rent and deposit show here.</p>
      )}
    </PortalShell>
  );
}

export default function OwnerLeasePage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body />
    </Suspense>
  );
}
