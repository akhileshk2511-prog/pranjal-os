import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatDate, formatINR, formatINRCompact } from '@/lib/format';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { listDeposits, type DepositFilter } from '@/modules/deposits/queries';

export const metadata: Metadata = { title: 'Deposits' };

type SP = Promise<{ f?: string }>;

const TABS: { key: DepositFilter; label: string }[] = [
  { key: 'held', label: 'Held' },
  { key: 'pending', label: 'To collect' },
  { key: 'refund_due', label: 'Refund due' },
  { key: 'settled', label: 'Settled' },
  { key: 'all', label: 'All' },
];

const tab = (on: boolean) => cn('rounded-xs px-3 py-1 whitespace-nowrap', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  if (!can(session, 'deposits', 'view')) return <p className="text-ui text-fg-muted">You do not have access to deposits.</p>;
  const sp = await searchParams;
  const current = TABS.find((t) => t.key === sp.f) ?? TABS[0]!;
  const { rows, totals } = await listDeposits(session, current.key);
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Held by us" value={formatINRCompact(totals.heldByUsPaise)} />
        <StatTile label="Held by landlords" value={formatINRCompact(totals.heldByLandlordPaise)} />
        <StatTile label="Still to collect" value={formatINRCompact(totals.pendingPaise)} />
        <StatTile label="Refunds due on ended leases" value={formatINRCompact(totals.refundDuePaise)} />
      </div>
      <nav className="flex w-fit max-w-full overflow-x-auto rounded-sm border border-border p-0.5 text-ui" aria-label="Deposit filter">
        {TABS.map((t) => (
          <Link key={t.key} href={`/app/deposits?f=${t.key}`} aria-current={t.key === current.key ? 'page' : undefined} className={tab(t.key === current.key)}>{t.label}</Link>
        ))}
      </nav>
      {rows.length ? (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full text-ui" data-testid="deposits-table">
            <thead className="border-b border-border bg-neutral-50 text-left text-ui-sm text-fg-muted dark:bg-surface-raised">
              <tr>
                <th className="px-3 py-2 font-medium">Lease</th>
                <th className="px-3 py-2 font-medium">Tenant</th>
                <th className="px-3 py-2 text-right font-medium">Agreed</th>
                <th className="px-3 py-2 text-right font-medium">Held by us</th>
                <th className="px-3 py-2 text-right font-medium">Held by landlord</th>
                <th className="px-3 py-2 text-right font-medium">Refunded</th>
                <th className="px-3 py-2 font-medium">Ends</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.leaseId} className="border-b border-border last:border-0" data-testid="deposit-row">
                  <td className="px-3 py-2">
                    <Link href={`/app/leases/${r.leaseId}#deposit`} className="font-medium hover:underline">{r.code}</Link>
                    <div className="max-w-56 truncate text-caption text-fg-muted">{r.place}</div>
                  </td>
                  <td className="px-3 py-2">{r.tenant ?? ''}</td>
                  <td className="tnum px-3 py-2 text-right">{formatINR(r.agreedPaise)}</td>
                  <td className="tnum px-3 py-2 text-right">{formatINR(r.heldByUsPaise)}</td>
                  <td className="tnum px-3 py-2 text-right">{formatINR(r.heldByLandlordPaise)}</td>
                  <td className="tnum px-3 py-2 text-right">{formatINR(r.refundedPaise)}</td>
                  <td className="tnum px-3 py-2">{formatDate(r.endDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted">Nothing here.</p>
      )}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title="Deposits" description="Every security deposit on a double-entry ledger: who holds it, what was deducted, what was refunded." />
      <div className="px-4 pb-8 md:px-6">
        <Suspense fallback={<div className="flex flex-col gap-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>}>
          <Body searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
