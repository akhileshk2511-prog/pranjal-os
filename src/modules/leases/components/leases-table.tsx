import Link from 'next/link';
import { formatDate, formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { LeaseRow } from '../types';
import { LeaseStatusBadge, RenewalBadge } from './badges';

function daysLabel(r: LeaseRow): string {
  if (r.status === 'draft') return `Starts ${formatDate(r.startDate)}`;
  if (r.daysLeft < 0) return `Ended ${formatDate(r.endDate)}`;
  if (r.daysLeft === 0) return 'Ends today';
  return `${r.daysLeft} days left`;
}

export function LeasesTable({ rows, empty }: { rows: LeaseRow[]; empty: string }) {
  if (!rows.length) return <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full text-ui" data-testid="leases-table">
        <thead className="border-b border-border bg-neutral-50 text-left text-ui-sm text-fg-muted dark:bg-surface-raised">
          <tr>
            <th className="px-3 py-2 font-medium">Lease</th>
            <th className="px-3 py-2 font-medium">Property</th>
            <th className="px-3 py-2 font-medium">Tenant</th>
            <th className="px-3 py-2 text-right font-medium">Rent</th>
            <th className="px-3 py-2 font-medium">Term</th>
            <th className="px-3 py-2 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-border last:border-0 hover:bg-neutral-50 dark:hover:bg-surface-raised" data-testid="lease-row">
              <td className="px-3 py-2">
                <Link href={`/app/leases/${r.id}`} className="font-medium text-fg hover:underline" prefetch>
                  {r.code}
                </Link>
                {r.agentName ? <div className="text-caption text-fg-muted">{r.agentName}</div> : null}
              </td>
              <td className="px-3 py-2">
                <div className="max-w-64 truncate">{r.place}</div>
                <div className="text-caption text-fg-muted">{[r.microMarket, r.listingCode].filter(Boolean).join(' · ')}</div>
              </td>
              <td className="px-3 py-2">
                <div>{r.licensee ?? 'Not added'}</div>
                {r.licensor ? <div className="text-caption text-fg-muted">Landlord: {r.licensor}</div> : null}
              </td>
              <td className="tnum px-3 py-2 text-right">{formatINR(r.rentPaiseMonthly)}</td>
              <td className="px-3 py-2">
                <div className="tnum">{formatDate(r.startDate)} to {formatDate(r.endDate)}</div>
                <div className={cn('text-caption', r.daysLeft >= 0 && r.daysLeft <= 30 && r.status !== 'draft' ? 'text-danger-text' : 'text-fg-muted')}>{daysLabel(r)}</div>
              </td>
              <td className="px-3 py-2">
                <div className="flex flex-wrap gap-1">
                  <LeaseStatusBadge status={r.status} />
                  <RenewalBadge status={r.renewalStatus} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
