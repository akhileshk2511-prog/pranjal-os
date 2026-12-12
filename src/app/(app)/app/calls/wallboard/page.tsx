import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ChevronLeft } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { scopeFor } from '@/lib/rbac';
import { Wallboard } from '@/modules/calling-kpis/components/wallboard';
import { floorToday, leaderboard, queueProgress } from '@/modules/calling-kpis/queries';

export const metadata: Metadata = { title: 'Calling wallboard' };

async function Body() {
  const session = await requireSession();
  const scope = scopeFor(session, 'calls', 'view');
  if (!scope || scope === 'own') return <p className="px-6 text-ui text-fg-muted">The wallboard is for team leads and managers.</p>;
  const snap = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const floor = await floorToday(tx);
    const queues = await queueProgress(tx);
    return { floor, queues, board: leaderboard(floor), at: new Date().toISOString() };
  });
  return <Wallboard initial={snap} orgId={session.orgId} />;
}

export default function Page() {
  return (
    <>
      <PageHeader
        title="Wallboard"
        description="Live: who is on a call, queue progress and today against target."
        actions={
          <Link href="/app/calls" className="flex items-center gap-1 text-ui text-fg-muted hover:text-fg">
            <ChevronLeft className="size-4" /> Calling floor
          </Link>
        }
      />
      <Suspense fallback={<div className="mx-4 h-96 animate-pulse rounded-md bg-neutral-50 md:mx-6 dark:bg-surface-raised" />}>
        <Body />
      </Suspense>
    </>
  );
}
