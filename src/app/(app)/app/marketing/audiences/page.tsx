import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { AudiencesView } from '@/modules/audiences/components/audiences-view';
import { listAudienceSegments } from '@/modules/audiences/queries';

export const metadata: Metadata = { title: 'Ad audiences' };

async function Body() {
  const s = await requireSession();
  if (!can(s, 'ads', 'view')) notFound();
  const rows = await listAudienceSegments(s);
  return (
    <>
      <PageHeader title="Ad audiences" description="Send a segment to Meta Custom Audiences or Google Customer Match. Phones and emails are normalised and hashed before upload, and people without ads consent are left out." />
      <div className="px-4 pb-8 md:px-6"><AudiencesView rows={rows} canSync={can(s, 'ads', 'edit')} /></div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-40 w-full" /></div>}>
      <Body />
    </Suspense>
  );
}
