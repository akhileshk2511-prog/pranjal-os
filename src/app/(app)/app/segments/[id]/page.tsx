import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { SegmentBuilder } from '@/modules/segments/components/segment-builder';
import { getSegment, segmentOptions } from '@/modules/segments/queries';

export const metadata: Metadata = { title: 'Segment' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (!can(session, 'segments', 'view')) return <NoAccess what="Segments" />;
  const { id } = await params;
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const s = await getSegment(tx, id);
    return s ? { s, options: await segmentOptions(tx) } : null;
  });
  if (!data) notFound();
  return (
    <>
      <PageHeader title={data.s.name} description={data.s.managed ? `${data.s.memberCount} contacts. This list is kept by another module, so its rules are not edited here.` : 'Members are counted again every 15 minutes, and whenever a broadcast or automation uses it.'} />
      <div className="px-4 pb-10 md:px-6">
        {data.s.managed ? null : <SegmentBuilder segment={data.s} options={data.options} canEdit={can(session, 'segments', 'edit')} />}
      </div>
    </>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="px-4 pt-3 text-caption md:px-6"><Link href="/app/segments" className="text-fg-muted hover:text-primary">Segments</Link></div>
      <Suspense fallback={<div className="p-6"><Skeleton className="h-96 w-full" /></div>}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}
