import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { AreaEditor } from '@/modules/cms/areas/components/area-editor';
import { getAreaForEdit } from '@/modules/cms/areas/queries';

export const metadata: Metadata = { title: 'Edit area guide' };

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !can(session, 'cms', 'view')) notFound();
  const area = await getAreaForEdit(session, id);
  if (!area) notFound();
  return (
    <>
      <PageHeader title={`${area.name} area guide`} actions={<Link href="/app/cms/areas" className="rounded-sm border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">All areas</Link>} />
      <div className="px-4 pb-10 md:px-6">
        <AreaEditor key={`${area.guideId ?? 'new'}-${area.status}-${area.lastReviewedAt ?? ''}`} area={area} canPublish={can(session, 'cms', 'approve')} />
      </div>
    </>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <Suspense fallback={<div className="p-6"><Skeleton className="h-[600px] w-full" /></div>}>
        <Editor params={params} />
      </Suspense>
    </div>
  );
}
