import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { SegmentBuilder } from '@/modules/segments/components/segment-builder';
import { segmentOptions } from '@/modules/segments/queries';

export const metadata: Metadata = { title: 'New segment' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'segments', 'create')) return <NoAccess what="Creating segments" />;
  const options = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => segmentOptions(tx));
  return <SegmentBuilder segment={null} options={options} canEdit />;
}

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="px-4 pt-3 text-caption md:px-6"><Link href="/app/segments" className="text-fg-muted hover:text-primary">Segments</Link></div>
      <PageHeader title="New segment" description="Add rules and watch the count change. Nothing is sent from here." />
      <div className="px-4 pb-10 md:px-6">
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <Body />
        </Suspense>
      </div>
    </div>
  );
}
