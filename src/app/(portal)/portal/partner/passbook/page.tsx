import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatINR } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { PartnerFrame } from '@/modules/portal/partner/frame';
import { passbook } from '@/modules/portal/partner/queries';
import { COMMISSION_LABEL } from '@/modules/portal/partner/service';
import { PortalSkeleton, StatTile } from '@/modules/portal/shell/portal-shell';

export const metadata = { title: 'Passbook' };

const PAYOUT: Record<string, string> = { pending: 'Being prepared', approved: 'Approved', paid: 'Paid', cancelled: 'Cancelled' };

async function Body() {
  const s = await requirePortalSession('partner');
  const pb = await passbook(s);
  return (
    <PartnerFrame session={s} active="/portal/partner/passbook">
      <h1 className="mb-4 font-display text-h2 font-bold">Passbook</h1>
      <div className="mb-5 grid grid-cols-3 gap-2">
        <StatTile label="Expected" value={formatINR(pb.totals.expectedPaise)} testId="passbook-expected" />
        <StatTile label="Due to you" value={formatINR(pb.totals.duePaise)} testId="passbook-due" />
        <StatTile label="Paid, after TDS" value={formatINR(pb.totals.paidPaise)} testId="passbook-paid" />
      </div>
      <h2 className="mb-2 font-display text-h4 font-semibold">Commission</h2>
      {pb.lines.length ? (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid="passbook-lines">
          {pb.lines.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 p-3 text-ui" data-testid="passbook-line" data-status={l.status}>
              <div className="min-w-0">
                <div className="truncate font-medium">{l.label}</div>
                <div className="text-caption text-fg-muted">
                  {[l.dueDate ? `Due ${formatDate(l.dueDate)}` : null, l.tdsPaise ? `TDS ${formatINR(l.tdsPaise)}` : null, l.payoutRef ? `Ref ${l.payoutRef}` : null].filter(Boolean).join(', ')}
                </div>
              </div>
              <div className="text-right">
                <div className="font-medium tabular-nums">{formatINR(l.amountPaise)}</div>
                <Badge variant={l.status === 'paid' || l.status === 'settled' ? 'success' : l.status === 'projected' ? 'neutral' : 'brand'}>{COMMISSION_LABEL[l.status]}</Badge>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-dashed border-border bg-surface p-4 text-ui text-fg-muted" data-testid="passbook-empty">
          Commission shows up here as soon as one of your clients books.
        </p>
      )}
      <h2 className="mt-6 mb-2 font-display text-h4 font-semibold">Payouts</h2>
      {pb.payouts.length ? (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid="payout-list">
          {pb.payouts.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 p-3 text-ui">
              <div>
                <div className="font-medium tabular-nums">{formatINR(p.amountPaise - p.tdsPaise)}</div>
                <div className="text-caption text-fg-muted">
                  {[p.paidAt ? `Paid ${formatDate(p.paidAt)}` : `Raised ${formatDate(p.createdAt)}`, p.tdsPaise ? `TDS ${formatINR(p.tdsPaise)}` : null, p.reference ? `Ref ${p.reference}` : null]
                    .filter(Boolean)
                    .join(', ')}
                </div>
              </div>
              <Badge variant={p.status === 'paid' ? 'success' : p.status === 'cancelled' ? 'neutral' : 'brand'}>{PAYOUT[p.status] ?? p.status}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-dashed border-border bg-surface p-4 text-ui text-fg-muted">No payouts yet.</p>
      )}
    </PartnerFrame>
  );
}

export default function PassbookPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body />
    </Suspense>
  );
}
