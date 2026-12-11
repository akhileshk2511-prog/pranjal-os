import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { PipelineBoard } from '@/modules/pipelines/components/board';
import { boardData, listPipelines } from '@/modules/pipelines/queries';

export const metadata: Metadata = { title: 'Pipeline' };

async function Body({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const [session, sp] = await Promise.all([requireSession(), searchParams]);
  if (!can(session, 'leads', 'view')) return <NoAccess what="the pipeline" />;
  const pid = typeof sp.p === 'string' && /^[0-9a-f-]{36}$/i.test(sp.p) ? sp.p : null;
  const { data, pipelines } = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => ({
    data: await boardData(tx, session, pid),
    pipelines: await listPipelines(tx),
  }));
  if (!data) return <p className="px-6 text-ui text-fg-muted">No pipelines yet. Add one in Settings, Pipelines.</p>;
  return (
    <PipelineBoard
      key={session.userId}
      initial={data}
      pipelines={pipelines.map((p) => ({ id: p.id, name: p.name }))}
      orgId={session.orgId}
      me={{ id: session.userId, name: session.fullName }}
      canEdit={can(session, 'leads', 'edit')}
    />
  );
}

function BoardSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden px-4 md:px-6" aria-busy="true" aria-label="Loading pipeline">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex w-72 shrink-0 flex-col gap-2 rounded-md border border-border bg-neutral-50 p-2 dark:bg-surface">
          <Skeleton className="h-5 w-28" />
          {Array.from({ length: 4 - (i % 3) }, (_, j) => <Skeleton key={j} className="h-24 w-full" />)}
        </div>
      ))}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
      <PageHeader title="Pipeline" description="Drag a lead to move it. Everyone on the board sees the change live." />
      <Suspense fallback={<BoardSkeleton />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
