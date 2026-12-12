import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { VisitCard } from '@/modules/visits/components/visit-card';
import { getVisit } from '@/modules/visits/queries';

export const metadata: Metadata = { title: 'Visit' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  const visit = id.length <= 64 ? await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getVisit(tx, session, id)) : null;
  if (!visit) notFound();
  return <VisitCard visit={visit} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 md:px-6">
      <Link href="/app/visits" className="mb-4 inline-block text-ui text-fg-muted hover:text-fg">All visits</Link>
      <Suspense fallback={<div className="space-y-2"><Skeleton className="h-8 w-48" /><Skeleton className="h-24 w-full" /><Skeleton className="h-11 w-full" /></div>}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}
