import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { istToday } from '@/modules/bookings/service';
import { ExpensesView } from '@/modules/payments/components/money-views';
import { listExpenses } from '@/modules/payments/queries';

export const metadata: Metadata = { title: 'Expenses' };

async function Body() {
  const s = await requireSession();
  const rows = await listExpenses(s);
  return (
    <>
      <PageHeader title="Expenses" description="Photography, ads, legal and other spend, linked to deals, listings or campaigns for profit per deal and campaign ROI." />
      <div className="px-4 pb-8 md:px-6">
        <ExpensesView rows={rows} canCreate={can(s, 'expenses', 'create')} canDelete={can(s, 'expenses', 'delete')} today={istToday()} />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 w-full" /></div>}>
        <Body />
      </Suspense>
    </div>
  );
}
