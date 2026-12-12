import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { assertCan } from '@/lib/rbac';
import { DealView } from '@/modules/deals/components/deal-view';
import { fetchDealDetail } from '@/modules/deals/queries';
import { DEAL_TYPE_LABEL } from '@/modules/deals/service';

export const metadata: Metadata = { title: 'Deal' };

async function Body({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const session = await requireSession();
  assertCan(session, 'deals', 'view');
  const deal = await fetchDealDetail(session, decodeURIComponent(code));
  if (!deal) notFound();
  return (
    <>
      <PageHeader title={`${deal.code} ${deal.title}`} description={`${DEAL_TYPE_LABEL[deal.dealType]} deal for ${deal.client.name}`} actions={<Badge variant="neutral">{deal.offers.length} {deal.offers.length === 1 ? 'offer' : 'offers'}</Badge>} />
      <div className="px-4 pb-8 md:px-6">
        <DealView deal={deal} />
      </div>
    </>
  );
}

export default function Page({ params }: { params: Promise<{ code: string }> }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Link href="/app/deals" className="mx-4 mt-4 inline-block text-ui text-fg-muted hover:text-fg md:mx-6">All deals</Link>
      <Suspense fallback={<div className="flex flex-col gap-3 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-72" /><Skeleton className="h-40 w-full" /><Skeleton className="h-64 w-full" /></div>}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}
