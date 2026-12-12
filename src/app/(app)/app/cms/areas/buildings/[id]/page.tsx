import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { BuildingEditor } from '@/modules/cms/areas/components/building-editor';
import { getBuildingForEdit } from '@/modules/cms/areas/queries';

export const metadata: Metadata = { title: 'Building page text' };

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !can(session, 'cms', 'view')) notFound();
  const b = await getBuildingForEdit(session, id);
  if (!b) notFound();
  return (
    <>
      <PageHeader title={b.name} description={`Building page text, ${b.localityName}`} actions={<Link href="/app/cms/areas?tab=buildings" className="rounded-sm border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">All buildings</Link>} />
      <div className="px-4 pb-10 md:px-6"><BuildingEditor building={b} /></div>
    </>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense fallback={<div className="p-6"><Skeleton className="h-96 w-full" /></div>}>
        <Editor params={params} />
      </Suspense>
    </div>
  );
}
