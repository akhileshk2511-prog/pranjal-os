import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Plus } from 'lucide-react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { listQueues } from '@/modules/call-queues/queries';

export const metadata: Metadata = { title: 'Calling lists' };

const STATUS_TONE = { active: 'success', paused: 'warning', draft: 'neutral', completed: 'info' } as const;

async function Body() {
  const session = await requireSession();
  if (!can(session, 'call_queues', 'view')) return <NoAccess what="Calling lists" />;
  const queues = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listQueues(tx, session));
  if (!queues.length) return <EmptyState title="No calling lists yet" description="Build a list from leads or upload numbers, pick callers and go live." />;
  return (
    <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 bg-white dark:bg-surface" data-testid="queue-list">
      {queues.map((q) => (
        <li key={q.id}>
          <Link href={`/app/call-queues/${q.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-neutral-50 dark:hover:bg-surface-raised">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium">{q.name}</span>
                <Badge variant={STATUS_TONE[q.status]}>{q.status}</Badge>
                <Badge variant={q.listKind === 'cold' ? 'warning' : 'neutral'}>{q.listKind === 'cold' ? 'Cold, 140-series' : 'Enquired'}</Badge>
              </div>
              <p className="text-xs text-fg-muted">
                {q.counts.total.toLocaleString('en-IN')} numbers, {q.counts.connects.toLocaleString('en-IN')} connects, {q.members.length} callers
                {q.campaignName ? `, ${q.campaignName}` : ''}
              </p>
            </div>
            <div className="w-40">
              <div className="h-2 overflow-hidden rounded-full bg-neutral-100" aria-label={`${q.progress}% worked`}>
                <div className="h-full bg-brand-600" style={{ width: `${q.progress}%` }} />
              </div>
              <p className="mt-1 text-right text-xs text-fg-muted">{q.progress}% worked</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Actions() {
  const session = await requireSession();
  if (!can(session, 'call_queues', 'create')) return null;
  return (
    <Button asChild size="sm">
      <Link href="/app/call-queues/new">
        <Plus aria-hidden /> New list
      </Link>
    </Button>
  );
}

export default function Page() {
  return (
    <>
      <PageHeader
        title="Calling lists"
        description="Who to call, in what order, by whom. Cold lists need a 140-series number and a DND scrub."
        actions={
          <Suspense fallback={null}>
            <Actions />
          </Suspense>
        }
      />
      <div className="mx-auto w-full max-w-5xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
