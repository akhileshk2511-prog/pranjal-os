import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { QueueBuilder } from '@/modules/call-queues/components/queue-builder';
import { builderOptions } from '@/modules/call-queues/queries';
import { telephonySettings } from '@/modules/calls/place';

export const metadata: Metadata = { title: 'New calling list' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'call_queues', 'create')) return <NoAccess what="Calling lists" />;
  const opts = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => ({
    ...(await builderOptions(tx)),
    promoCallerId: (await telephonySettings(tx, session.orgId)).promoCallerId ?? null,
  }));
  return <QueueBuilder options={opts} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="New calling list" description="Pick the numbers, say whether they enquired, choose callers. You can go live from the next screen." />
      <div className="mx-auto w-full max-w-4xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
