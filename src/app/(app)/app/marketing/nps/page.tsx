import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NpsView } from '@/modules/nps/components/nps-view';
import { npsSummary } from '@/modules/nps/queries';

export const metadata: Metadata = { title: 'NPS' };

async function Body() {
  const s = await requireSession();
  if (!can(s, 'campaigns', 'view')) notFound();
  const n = await npsSummary(s);
  return (
    <>
      <PageHeader title="Net Promoter Score" description="How likely clients are to recommend Pranjal Properties, from 0 to 10. Last 90 days." />
      <div className="grid gap-6 px-4 pb-8 md:px-6">
        <div className="grid gap-3 sm:grid-cols-4" data-testid="nps-tiles">
          <StatTile label="NPS" value={n.nps == null ? 'No answers yet' : String(n.nps)} hint="Promoters minus detractors" />
          <StatTile label="Answered" value={`${n.answered.toLocaleString('en-IN')} of ${n.sent.toLocaleString('en-IN')}`} />
          <StatTile label="Promoters (9 to 10)" value={n.promoters.toLocaleString('en-IN')} />
          <StatTile label="Detractors (0 to 6)" value={n.detractors.toLocaleString('en-IN')} />
        </div>
        <NpsView rows={n.rows} canSend={can(s, 'campaigns', 'create')} />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 w-full" /></div>}>
      <Body />
    </Suspense>
  );
}
