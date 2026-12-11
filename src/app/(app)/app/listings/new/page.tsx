import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { listingFormOptions } from '@/modules/listings/queries';
import { ListingForm } from '@/modules/listings/components/listing-form';

export const metadata: Metadata = { title: 'New listing' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'listings', 'create')) return <NoAccess what="Creating listings" />;
  const options = await listingFormOptions(session);
  return <ListingForm options={options} currentUserId={session.userId} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} />}>
      <Body />
    </Suspense>
  );
}
