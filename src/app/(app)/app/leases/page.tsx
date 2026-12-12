import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatCount, formatINRCompact } from '@/lib/format';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { LeasesTable } from '@/modules/leases/components/leases-table';
import { leaseStats, listLeases, type LeaseFilter } from '@/modules/leases/queries';

export const metadata: Metadata = { title: 'Leases' };

type SP = Promise<{ f?: string; q?: string }>;

const TABS: { key: LeaseFilter; label: string; empty: string }[] = [
  { key: 'active', label: 'Running', empty: 'No running leases.' },
  { key: 'renewals', label: 'Renewals', empty: 'No leases are due for renewal in the next 90 days.' },
  { key: 'compliance', label: 'Registration and police', empty: 'Every lease is registered and police verified.' },
  { key: 'draft', label: 'Drafts', empty: 'No draft leases.' },
  { key: 'expired', label: 'Ended', empty: 'No ended leases yet.' },
  { key: 'all', label: 'All', empty: 'No leases yet. Create one from a rented listing.' },
];

const tab = (on: boolean) => cn('rounded-xs px-3 py-1 whitespace-nowrap', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');

async function Stats() {
  const session = await requireSession();
  const s = await leaseStats(session);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatTile label="Running leases" value={formatCount(s.active)} />
      <StatTile label="Renewals due (90 days)" value={formatCount(s.due90)} hint={`${formatCount(s.due30)} within 30 days`} />
      <StatTile label="Registration or police pending" value={formatCount(Math.max(s.registrationPending, s.policePending))} hint={`${formatCount(s.registrationPending)} registration, ${formatCount(s.policePending)} police`} />
      <StatTile label="Deposits we hold" value={formatINRCompact(s.depositsHeldPaise)} />
    </div>
  );
}

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const current = TABS.find((t) => t.key === sp.f) ?? TABS[0]!;
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 80) : '';
  const rows = await listLeases(session, { filter: current.key, q });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex max-w-full overflow-x-auto rounded-sm border border-border p-0.5 text-ui" aria-label="Lease filter">
          {TABS.map((t) => (
            <Link key={t.key} href={`/app/leases?${new URLSearchParams({ f: t.key, ...(q ? { q } : {}) })}`} aria-current={t.key === current.key ? 'page' : undefined} className={tab(t.key === current.key)}>
              {t.label}
            </Link>
          ))}
        </nav>
        <form action="/app/leases" className="flex gap-2">
          <input type="hidden" name="f" value={current.key} />
          <input name="q" defaultValue={q} placeholder="Search code, building, tenant" aria-label="Search leases" className="h-9 w-64 rounded-sm border border-border bg-surface px-3 text-ui" />
        </form>
      </div>
      <LeasesTable rows={rows} empty={q ? `No leases match "${q}".` : current.empty} />
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        title="Leases"
        description="Leave and licence agreements, rent, deposits and renewals. Renewal reminders go out at 90, 60 and 30 days."
        actions={<NewButton />}
      />
      <div className="flex flex-col gap-6 px-4 pb-8 md:px-6">
        <Suspense fallback={<div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>}>
          <Stats />
        </Suspense>
        <Suspense fallback={<div className="flex flex-col gap-2"><Skeleton className="h-9 w-96" /><Skeleton className="h-64 w-full" /></div>}>
          <Body searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

function NewButton() {
  return (
    <>
      <Link href="/app/leases/renewals" className="rounded-sm border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">Renewal board</Link>
      <Suspense fallback={null}>
        <NewButtonInner />
      </Suspense>
    </>
  );
}

async function NewButtonInner() {
  const session = await requireSession();
  if (!can(session, 'leases', 'create')) return null;
  return <Link href="/app/leases/new" className="rounded-sm bg-primary px-3 py-1.5 text-ui font-medium text-primary-fg hover:bg-primary-hover" data-testid="new-lease">New lease</Link>;
}
