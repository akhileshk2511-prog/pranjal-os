import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { pricingOverview } from '@/modules/payments/queries';
import { PricingView } from '@/modules/pricing/components/pricing-view';

export const metadata: Metadata = { title: 'Price lists and payment plans' };

async function Body() {
  const s = await requireSession();
  const projects = await pricingOverview(s);
  return (
    <>
      <PageHeader
        title="Price lists and payment plans"
        description="Rates apply to RERA carpet area. Changes affect new cost sheets only; issued cost sheets and bookings keep their price."
        actions={<Link href="/app/bookings" className="rounded-md border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">Bookings</Link>}
      />
      <div className="px-4 pb-8 md:px-6">
        <PricingView projects={projects} canEdit={can(s, 'bookings', 'edit')} />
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
