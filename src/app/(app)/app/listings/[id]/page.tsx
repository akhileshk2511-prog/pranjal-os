import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { getListing, listingFormOptions } from '@/modules/listings/queries';
import { ListingForm } from '@/modules/listings/components/listing-form';

export const metadata: Metadata = { title: 'Edit listing' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, requireSession()]);
  if (!can(session, 'listings', 'view')) return <NoAccess what="Listings" />;
  const [listing, options] = await Promise.all([getListing(session, id), listingFormOptions(session)]);
  if (!listing) notFound();
  if (!listing.canEdit) return <NoAccess what={`Editing ${listing.code}`} />;
  return <ListingForm key={listing.id} options={options} initial={listing} currentUserId={session.userId} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<TableSkeleton rows={8} />}>
      <Body params={params} />
    </Suspense>
  );
}
