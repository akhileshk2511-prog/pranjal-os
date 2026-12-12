import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { WorkflowEditor } from '@/modules/workflows/components/workflow-editor';
import { editorOptions, getWorkflow, listRuns } from '@/modules/workflows/queries';

export const metadata: Metadata = { title: 'Automation' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (!can(session, 'automation', 'view')) return <NoAccess what="Automations" />;
  const { id } = await params;
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const wf = await getWorkflow(tx, id);
    if (!wf) return null;
    const [options, runs] = await Promise.all([editorOptions(tx), listRuns(tx, { workflowId: wf.id, limit: 20 })]);
    return { wf, options, runs };
  });
  if (!data) notFound();
  return <WorkflowEditor wf={data.wf} options={data.options} initialRuns={data.runs} canEdit={can(session, 'automation', 'edit')} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col">
      <div className="px-4 pt-3 text-caption md:px-6">
        <Link href="/app/automations" className="text-fg-muted hover:text-primary">Automations</Link>
      </div>
      <Suspense
        fallback={
          <div className="flex flex-1 flex-col gap-2 p-4 md:px-6">
            <Skeleton className="h-9 w-80" />
            <Skeleton className="min-h-96 flex-1" />
          </div>
        }
      >
        <Body params={params} />
      </Suspense>
    </div>
  );
}
