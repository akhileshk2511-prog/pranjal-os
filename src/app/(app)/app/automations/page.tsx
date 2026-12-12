import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { NewWorkflowDialog } from '@/modules/workflows/components/new-workflow-dialog';
import { TRIGGER_LABEL } from '@/modules/workflows/graph';
import { listWorkflows } from '@/modules/workflows/queries';

export const metadata: Metadata = { title: 'Automations' };

const STATUS_BADGE = { active: 'success', paused: 'warning', draft: 'neutral', archived: 'neutral' } as const;
const STATUS_LABEL = { active: 'On', paused: 'Paused', draft: 'Draft', archived: 'Archived' } as const;

async function Body() {
  const session = await requireSession();
  if (!can(session, 'automation', 'view')) return <NoAccess what="Automations" />;
  const rows = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listWorkflows(tx));
  return (
    <>
      <PageHeader
        title="Automations"
        description="Follow-ups that run on their own when a lead comes in, moves stage or finishes a visit."
        actions={
          <div className="flex gap-2">
            <Link href="/app/automations/history" className="inline-flex h-9 items-center rounded-sm border border-border px-3 text-ui hover:bg-neutral-50 dark:hover:bg-surface-raised">Run history</Link>
            {can(session, 'automation', 'create') ? <NewWorkflowDialog /> : null}
          </div>
        }
      />
      <div className="px-4 pb-8 md:px-6">
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full text-ui" data-testid="workflow-table">
            <thead className="border-b border-border text-left text-caption text-fg-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Automation</th>
                <th className="px-3 py-2 font-medium">Starts when</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Steps</th>
                <th className="px-3 py-2 text-right font-medium">Running now</th>
                <th className="px-3 py-2 text-right font-medium">Finished, 7 days</th>
                <th className="px-3 py-2 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0 hover:bg-neutral-50 dark:hover:bg-surface-raised" data-testid="workflow-row">
                  <td className="px-3 py-2">
                    <Link href={`/app/automations/${r.id}`} className="font-medium text-fg hover:text-primary">{r.name}</Link>
                    {r.description && <div className="max-w-80 truncate text-caption text-fg-muted">{r.description}</div>}
                  </td>
                  <td className="px-3 py-2">{TRIGGER_LABEL[r.trigger]}</td>
                  <td className="px-3 py-2"><Badge variant={STATUS_BADGE[r.status]}>{STATUS_LABEL[r.status]}</Badge></td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.steps}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.live}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.completed7d}</td>
                  <td className="px-3 py-2 tabular-nums">{formatDate(r.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="p-6 text-center text-ui text-fg-muted">No automations yet. Start with a welcome message for new enquiries.</p>}
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div>}>
        <Body />
      </Suspense>
    </div>
  );
}
