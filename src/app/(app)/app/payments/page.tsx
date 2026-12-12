import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatINRCompact } from '@/lib/format';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { istToday } from '@/modules/bookings/service';
import { DemandsTable, PaymentsTable } from '@/modules/payments/components/money-views';
import { listDemands, listPayments } from '@/modules/payments/queries';

export const metadata: Metadata = { title: 'Payments and demands' };

type SP = Promise<{ show?: string }>;
const tab = (on: boolean) => cn('rounded-xs px-3 py-1', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');

async function Body({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const sp = await searchParams;
  const show = sp.show === 'overdue' || sp.show === 'all' ? sp.show : 'open';
  const [demands, overdue, pays] = await Promise.all([listDemands(s, show), show === 'overdue' ? Promise.resolve(null) : listDemands(s, 'overdue'), listPayments(s)]);
  const od = overdue ?? demands;
  const outstanding = demands.filter((d) => d.status !== 'paid' && d.status !== 'cancelled').reduce((a, d) => a + d.amountPaise + d.gstPaise + d.interestPaise - d.paidPaise, 0);
  const monthStart = istToday().slice(0, 8) + '01';
  const collected = pays.filter((p) => p.status === 'cleared' && p.receivedAt && new Date(p.receivedAt).toISOString().slice(0, 10) >= monthStart).reduce((a, p) => a + p.amountPaise, 0);
  return (
    <>
      <PageHeader title="Payments and demands" description="Demand letters go out on WhatsApp and email with a PDF link. Interest on late payment is worked out daily." />
      <div className="grid gap-6 px-4 pb-8 md:px-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <StatTile label={show === 'all' ? 'Outstanding (all shown)' : 'Outstanding on open demands'} value={formatINRCompact(outstanding)} />
          <StatTile label="Overdue demands" value={String(od.length)} />
          <StatTile label="Collected this month" value={formatINRCompact(collected)} />
        </div>
        <section className="grid gap-3">
          <nav className="flex w-fit rounded-sm border border-border p-0.5 text-ui" aria-label="Which demands">
            <Link href="/app/payments" aria-current={show === 'open' ? 'page' : undefined} className={tab(show === 'open')}>Open</Link>
            <Link href="/app/payments?show=overdue" aria-current={show === 'overdue' ? 'page' : undefined} className={tab(show === 'overdue')}>Overdue</Link>
            <Link href="/app/payments?show=all" aria-current={show === 'all' ? 'page' : undefined} className={tab(show === 'all')}>All</Link>
          </nav>
          <DemandsTable rows={demands} canSend={can(s, 'payments', 'create')} />
        </section>
        <section className="grid gap-3">
          <h2 className="font-display text-h4 font-semibold">Recent payments</h2>
          <PaymentsTable rows={pays} canEdit={can(s, 'payments', 'edit')} />
        </section>
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
