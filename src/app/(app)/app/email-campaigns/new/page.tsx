import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { audienceOptions } from '@/modules/broadcasts/queries';
import { EmailEditor } from '@/modules/email-campaigns/components/email-editor';
import { BLANK_EMAIL } from '@/modules/email-campaigns/schema';
import { pickableListings } from '@/modules/email-campaigns/queries';

export const metadata: Metadata = { title: 'New email' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'broadcasts', 'create')) return <NoAccess what="Email campaigns" />;
  const [listings, options] = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => Promise.all([pickableListings(tx), audienceOptions(tx)]));
  return <EmailEditor initial={BLANK_EMAIL(`${session.fullName.split(' ')[0]} at ${session.orgName}`)} listings={listings} options={options} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="New email" />
      <div className="mx-auto w-full max-w-7xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
