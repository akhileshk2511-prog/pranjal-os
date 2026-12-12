import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { istToday } from '@/modules/bookings/service';
import { BudgetsView } from '@/modules/budgets/components/budgets-view';
import { campaignOptions, listBudgets } from '@/modules/budgets/queries';

export const metadata: Metadata = { title: 'Marketing budgets' };

async function Body() {
  const s = await requireSession();
  if (!can(s, 'ads', 'view')) notFound();
  const [rows, camps] = await Promise.all([listBudgets(s), campaignOptions(s)]);
  return (
    <>
      <PageHeader title="Budgets" description="Ask for campaign budget and get it approved before money is spent. Approved amounts are added to the campaign budget." />
      <div className="px-4 pb-8 md:px-6">
        <BudgetsView rows={rows} campaigns={camps} canRequest={can(s, 'ads', 'create')} canApprove={can(s, 'ads', 'approve')} userId={s.userId} today={istToday()} />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 w-full" /></div>}>
      <Body />
    </Suspense>
  );
}
