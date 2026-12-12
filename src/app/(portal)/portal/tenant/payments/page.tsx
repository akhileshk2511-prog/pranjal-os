import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatINR } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { myBookings, myPayments } from '@/modules/portal/buyer/queries';
import { DEMAND_LABEL } from '@/modules/portal/buyer/service';
import { PortalSkeleton } from '@/modules/portal/shell/portal-shell';
import { Empty, SectionTitle, TenantFrame } from '@/modules/portal/tenant/frame';
import { tenantLeases } from '@/modules/portal/tenant/queries';
import { outstanding } from '@/modules/portal/tenant/service';

export const metadata = { title: 'Payments' };

const MODE: Record<string, string> = { upi: 'UPI', neft: 'NEFT', rtgs: 'RTGS', imps: 'IMPS', cheque: 'Cheque', cash: 'Cash', card: 'Card', gateway: 'Online' };
const PAY_STATUS: Record<string, string> = { pending: 'Clearing', cleared: 'Received', bounced: 'Bounced', refunded: 'Refunded', failed: 'Failed' };

async function Body() {
  const s = await requirePortalSession(['tenant', 'buyer']);
  const today = new Date().toISOString().slice(0, 10);
  const [leases, bookings, payments] = await Promise.all([tenantLeases(s, today), myBookings(s, today), myPayments(s)]);
  return (
    <TenantFrame session={s} active="/portal/tenant/payments">
      <h1 className="mb-4 font-display text-h2 font-bold">Payments</h1>

      {bookings.map((b) => (
        <section key={b.id} className="mb-4" data-testid="buyer-demands" data-code={b.code}>
          <SectionTitle
            action={
              <a href={`/portal/tenant/pdf/booking-form/${b.id}`} className="text-ui text-primary" target="_blank" rel="noreferrer">
                Booking form
              </a>
            }
          >
            {b.project}, {b.unit}
          </SectionTitle>
          <p className="mb-2 text-caption text-fg-muted">
            {b.code}. Paid so far {formatINR(b.paidPaise)} of {formatINR(b.agreementValuePaise)} agreement value.
          </p>
          {b.demands.length ? (
            <ul className="divide-y divide-border rounded-md border border-border bg-surface">
              {b.demands.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 p-3 text-ui" data-testid="buyer-demand" data-status={d.status}>
                  <div className="min-w-0">
                    <div className="truncate font-medium">{d.label}</div>
                    <div className="text-caption text-fg-muted">
                      {d.dueDate ? `Due ${formatDate(d.dueDate)}` : 'Due on the milestone'}
                      {d.interestPaise > 0 ? `, includes ${formatINR(d.interestPaise)} delay interest` : ''}
                    </div>
                    <a href={`/portal/tenant/pdf/demand/${d.id}`} className="text-caption text-primary" target="_blank" rel="noreferrer">
                      Demand letter
                    </a>
                  </div>
                  <div className="text-right">
                    <div className="font-medium tabular-nums">{formatINR(d.balancePaise > 0 ? d.balancePaise : d.amountPaise + d.gstPaise)}</div>
                    <Badge variant={d.status === 'paid' ? 'success' : d.status === 'overdue' ? 'danger' : 'neutral'}>{DEMAND_LABEL[d.status] ?? d.status}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No demands raised yet.</Empty>
          )}
        </section>
      ))}

      {leases.map((l) => {
        const rows = l.schedule.filter((r) => r.dueDate <= today || outstanding(r) > 0).slice(-6).reverse();
        return (
          <section key={l.id} className="mb-4" data-testid="tenant-rent" data-code={l.code}>
            <SectionTitle>Rent for {l.title}</SectionTitle>
            {rows.length ? (
              <ul className="divide-y divide-border rounded-md border border-border bg-surface">
                {rows.map((r) => (
                  <li key={r.dueDate} className="flex items-center justify-between gap-3 p-3 text-ui">
                    <span className="tabular-nums">{formatDate(r.dueDate)}</span>
                    <span className="tabular-nums">{formatINR(r.amountPaise)}</span>
                    <Badge variant={r.status === 'paid' ? 'success' : r.status === 'overdue' || (r.dueDate < today && outstanding(r) > 0) ? 'danger' : 'neutral'}>
                      {r.status === 'paid' ? 'Paid' : r.dueDate < today && outstanding(r) > 0 ? 'Overdue' : 'Upcoming'}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No rent schedule yet.</Empty>
            )}
            <div className="mt-3 rounded-md border border-border bg-surface p-3 text-ui" data-testid="tenant-deposit-card">
              <div className="font-medium">Security deposit</div>
              <dl className="mt-1 grid grid-cols-2 gap-1 tabular-nums">
                <dt className="text-fg-muted">Agreed</dt>
                <dd>{formatINR(l.deposit.agreedPaise)}</dd>
                <dt className="text-fg-muted">You paid</dt>
                <dd>{formatINR(l.deposit.receivedPaise)}</dd>
                <dt className="text-fg-muted">Held now</dt>
                <dd>{formatINR(l.deposit.refundablePaise)}</dd>
                {l.deposit.deductionsPaise > 0 ? (
                  <>
                    <dt className="text-fg-muted">Deductions</dt>
                    <dd>{formatINR(l.deposit.deductionsPaise)}</dd>
                  </>
                ) : null}
                {l.deposit.refundedPaise > 0 ? (
                  <>
                    <dt className="text-fg-muted">Refunded</dt>
                    <dd>{formatINR(l.deposit.refundedPaise)}</dd>
                  </>
                ) : null}
              </dl>
            </div>
          </section>
        );
      })}

      <SectionTitle>Payments received</SectionTitle>
      {payments.length ? (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid="buyer-payments">
          {payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 p-3 text-ui" data-testid="buyer-payment">
              <div className="min-w-0">
                <div className="font-medium tabular-nums">{formatINR(p.amountPaise)}</div>
                <div className="text-caption text-fg-muted">
                  {[p.receivedAt ? formatDate(p.receivedAt) : null, MODE[p.mode] ?? p.mode, p.reference, p.bookingCode ?? p.leaseCode].filter(Boolean).join(', ')}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Badge variant={p.status === 'cleared' ? 'success' : p.status === 'pending' ? 'neutral' : 'danger'}>{PAY_STATUS[p.status] ?? p.status}</Badge>
                {p.status === 'cleared' && p.bookingCode ? (
                  <a href={`/portal/tenant/pdf/receipt/${p.id}`} className="text-caption text-primary" target="_blank" rel="noreferrer">
                    Receipt{p.receiptCode ? ` ${p.receiptCode}` : ''}
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty testId="buyer-payments-empty">No payments recorded yet.</Empty>
      )}
    </TenantFrame>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body />
    </Suspense>
  );
}
