import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { InspectionEditor } from '@/modules/inspections/components/inspection-editor';
import { getInspection } from '@/modules/inspections/queries';
import { KIND_LABEL } from '@/modules/inspections/service';

export const metadata: Metadata = { title: 'Inspection' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !can(session, 'leases', 'view')) notFound();
  const ins = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getInspection(tx, session, id));
  if (!ins) notFound();
  return (
    <>
      <header className="mb-4">
        <h1 className="font-display text-h2 font-bold text-fg">{KIND_LABEL[ins.kind]} inspection</h1>
        <p className="text-ui text-fg-muted">
          {ins.property}
          {ins.leaseCode ? `, lease ${ins.leaseCode}` : ''}
          {ins.inspector ? `, by ${ins.inspector}` : ''}
        </p>
      </header>
      <InspectionEditor key={`${ins.id}-${ins.completedAt ?? 'open'}`} initial={ins} canEdit={can(session, 'leases', 'edit')} />
    </>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-6">
      <Link href="/app/inspections" className="mb-4 inline-block text-ui text-fg-muted hover:text-fg">
        All inspections
      </Link>
      <Suspense fallback={<div className="space-y-2"><Skeleton className="h-8 w-56" /><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}
