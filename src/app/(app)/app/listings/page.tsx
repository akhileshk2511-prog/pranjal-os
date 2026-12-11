import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { listListings, listingFormOptions } from '@/modules/listings/queries';
import { ListingsView } from '@/modules/listings/components/listings-view';

export const metadata: Metadata = { title: 'Listings' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'listings', 'view')) return <NoAccess what="Listings" />;
  const [rows, options] = await Promise.all([listListings(session), listingFormOptions(session)]);
  return (
    <ListingsView
      rows={rows}
      markets={options.microMarkets.map((m) => ({ id: m.id, name: m.name }))}
      agents={options.agents}
      currentUserId={session.userId}
      canCreate={can(session, 'listings', 'create')}
      canDelete={can(session, 'listings', 'delete')}
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={10} />}>
      <Body />
    </Suspense>
  );
}
