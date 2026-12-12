import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { InvoicesTable } from '@/modules/payments/components/money-views';
import { listInvoices } from '@/modules/payments/queries';

export const metadata: Metadata = { title: 'Invoices' };

async function Body() {
  const s = await requireSession();
  const rows = await listInvoices(s);
  return (
    <>
      <PageHeader title="Invoices" description="GST brokerage invoices, SAC 997221. CGST and SGST inside Maharashtra, IGST outside. Series restarts each financial year." />
      <div className="px-4 pb-8 md:px-6">
        <InvoicesTable rows={rows} canEdit={can(s, 'invoices', 'edit')} />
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
