import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { LeaseForm } from '@/modules/leases/components/lease-form';
import { istToday } from '@/modules/visits/queries';

export const metadata: Metadata = { title: 'New lease' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'leases', 'create')) return <p className="text-ui text-fg-muted">You cannot create leases. Ask a manager.</p>;
  return <LeaseForm today={istToday()} />;
}

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title="New lease" description={<Link href="/app/leases" className="hover:underline">All leases</Link>} />
      <div className="px-4 pb-8 md:px-6">
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <Body />
        </Suspense>
      </div>
    </div>
  );
}
