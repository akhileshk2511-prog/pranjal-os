import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { ConversionsView } from '@/modules/conversions/components/conversions-view';
import { listConversions } from '@/modules/conversions/queries';

export const metadata: Metadata = { title: 'Offline conversions' };

type SP = Promise<{ status?: string }>;
const pill = (on: boolean) => cn('rounded-xs px-3 py-1', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');
const FILTERS = [['', 'All'], ['sent', 'Sent'], ['failed', 'Failed'], ['skipped_no_consent', 'No consent']] as const;

async function Body({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  if (!can(s, 'ads', 'view')) notFound();
  const { status = '' } = await searchParams;
  const { rows, stats } = await listConversions(s, status);
  return (
    <>
      <PageHeader title="Offline conversions" description="Site visits and bookings are sent back to Meta and Google with hashed phone and email only, and only for people who agreed to ads matching." />
      <div className="grid gap-6 px-4 pb-8 md:px-6">
        <div className="grid gap-3 sm:grid-cols-4">
          <StatTile label="Sent (30 days)" value={stats.sent.toLocaleString('en-IN')} />
          <StatTile label="Waiting" value={stats.pending.toLocaleString('en-IN')} />
          <StatTile label="Failed" value={stats.failed.toLocaleString('en-IN')} />
          <StatTile label="Held back, no consent" value={stats.skipped.toLocaleString('en-IN')} />
        </div>
        <nav className="flex w-fit rounded-sm border border-border p-0.5 text-ui" aria-label="Filter by status">
          {FILTERS.map(([k, label]) => (
            <Link key={k} href={k ? `/app/marketing/conversions?status=${k}` : '/app/marketing/conversions'} aria-current={k === status ? 'page' : undefined} className={pill(k === status)}>{label}</Link>
          ))}
        </nav>
        <ConversionsView rows={rows} canRetry={can(s, 'ads', 'edit')} canSend={can(s, 'ads', 'create')} />
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 w-full" /></div>}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
