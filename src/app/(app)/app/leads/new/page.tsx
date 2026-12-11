import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { NewLeadPage } from '@/modules/leads/components/new-lead-page';
import { leadListOptionsTx } from '@/modules/leads/queries';

export const metadata: Metadata = { title: 'New lead' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'leads', 'create')) return <NoAccess what="Adding leads" />;
  const options = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => leadListOptionsTx(tx));
  return (
    <>
      <PageHeader title="New lead" description="Type the mobile first. We check for an existing record as you type." />
      <div className="max-w-2xl px-4 pb-10 md:px-6">
        <NewLeadPage options={{ owners: options.owners, microMarkets: options.microMarkets, campaigns: options.campaigns }} canAssign={can(session, 'leads', 'assign')} />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} />}>
      <Body />
    </Suspense>
  );
}
