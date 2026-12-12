import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatDate, formatINR } from '@/lib/format';
import { listLeases } from '@/modules/leases/queries';
import { RENEWAL_LABEL, renewalDraft, type RenewalStatus } from '@/modules/leases/service';
import type { LeaseRow } from '@/modules/leases/types';

export const metadata: Metadata = { title: 'Lease renewals' };

const COLUMNS: RenewalStatus[] = ['due_90', 'due_60', 'due_30', 'in_negotiation'];

function Card({ r }: { r: LeaseRow }) {
  const d = renewalDraft({ startDate: r.startDate, endDate: r.endDate, rentPaiseMonthly: r.rentPaiseMonthly, depositPaise: r.depositPaise });
  return (
    <Link href={`/app/leases/${r.id}`} className="block rounded-sm border border-border bg-surface p-3 shadow-xs hover:border-primary" data-testid="renewal-card">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{r.code}</span>
        <span className={r.daysLeft <= 30 ? 'tnum text-ui-sm text-danger-text' : 'tnum text-ui-sm text-fg-muted'}>{r.daysLeft} days</span>
      </div>
      <div className="truncate text-ui">{r.place}</div>
      <div className="text-ui-sm text-fg-muted">{r.licensee ?? 'Tenant not added'}</div>
      <div className="mt-1 text-ui-sm">
        <span className="tnum">{formatINR(r.rentPaiseMonthly)}</span>
        <span className="text-fg-muted"> now, about </span>
        <span className="tnum">{formatINR(d.rentPaiseMonthly)}</span>
        <span className="text-fg-muted"> on renewal</span>
      </div>
      <div className="text-caption text-fg-muted">Ends {formatDate(r.endDate)}{r.agentName ? ` · ${r.agentName}` : ''}</div>
    </Link>
  );
}

async function Board() {
  const session = await requireSession();
  const rows = await listLeases(session, { filter: 'renewals', limit: 500 });
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" data-testid="renewal-board">
      {COLUMNS.map((c) => {
        const items = rows.filter((r) => r.renewalStatus === c);
        return (
          <section key={c} className="flex flex-col gap-2 rounded-md bg-neutral-50 p-3 dark:bg-surface-raised" data-testid={`renewal-col-${c}`}>
            <h2 className="flex items-center justify-between text-ui font-semibold">
              {RENEWAL_LABEL[c]} <span className="tnum text-fg-muted">{items.length}</span>
            </h2>
            {items.length ? items.map((r) => <Card key={r.id} r={r} />) : <p className="text-ui-sm text-fg-muted">None</p>}
          </section>
        );
      })}
    </div>
  );
}

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <PageHeader
        title="Lease renewals"
        description={<>Leases move here automatically 90, 60 and 30 days before they end, with a task for the agent. <Link href="/app/leases" className="underline">All leases</Link></>}
      />
      <div className="px-4 pb-8 md:px-6">
        <Suspense fallback={<div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-64" />)}</div>}>
          <Board />
        </Suspense>
      </div>
    </div>
  );
}
