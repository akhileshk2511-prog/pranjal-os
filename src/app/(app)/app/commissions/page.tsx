import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { CommissionBoard } from '@/modules/payments/components/money-views';
import { listCommissions } from '@/modules/payments/queries';

export const metadata: Metadata = { title: 'Commissions' };

async function Body() {
  const s = await requireSession();
  const rows = await listCommissions(s);
  return (
    <>
      <PageHeader
        title="Commissions"
        description="Projected at booking, Due on confirmation. Firm brokerage moves to Invoiced and Paid through invoices; agent and partner payouts are marked paid here (partners net of 2% TDS)."
        actions={<Link href="/app/invoices" className="rounded-md border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">Invoices</Link>}
      />
      <div className="px-4 pb-8 md:px-6">
        <CommissionBoard rows={rows} canEdit={can(s, 'commissions', 'edit')} canInvoice={can(s, 'invoices', 'create')} />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-96 w-full" /></div>}>
        <Body />
      </Suspense>
    </div>
  );
}
