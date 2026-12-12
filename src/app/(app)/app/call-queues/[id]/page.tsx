import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ChevronLeft } from 'lucide-react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { QueueControls } from '@/modules/call-queues/components/queue-controls';
import { listQueues, queueItems } from '@/modules/call-queues/queries';

export const metadata: Metadata = { title: 'Calling list' };

const ITEM_LABEL: Record<string, string> = {
  pending: 'To call',
  in_progress: 'Calling',
  done: 'Done',
  skipped: 'Skipped',
  dnd_blocked: 'DND blocked',
  max_attempts: 'Out of attempts',
};

function fmtDate(iso: string | null): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(iso));
}

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, requireSession()]);
  if (!can(session, 'call_queues', 'view')) return <NoAccess what="Calling lists" />;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [q] = await listQueues(tx, session, id);
    if (!q) return null;
    return { q, items: await queueItems(tx, id) };
  });
  if (!data) notFound();
  const { q, items } = data;
  const c = q.counts;
  const tiles: [string, number][] = [
    ['Numbers', c.total],
    ['To call', c.pending + c.inProgress],
    ['Done', c.done],
    ['Connects', c.connects],
    ['DND blocked', c.dndBlocked],
    ['Out of attempts', c.maxAttempts],
  ];
  return (
    <>
      <PageHeader
        title={q.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variant={q.status === 'active' ? 'success' : q.status === 'paused' ? 'warning' : 'neutral'}>{q.status}</Badge>
            <Badge variant={q.listKind === 'cold' ? 'warning' : 'neutral'}>{q.listKind === 'cold' ? 'Cold list (promotional)' : 'Enquired'}</Badge>
            <span>
              {q.mode} mode, up to {q.maxAttempts} attempts{q.callerIdNumber ? `, caller ID ${q.callerIdNumber}` : ''}
              {q.listKind === 'cold' ? `, DND scrub ${q.dndScrub.replace('_', ' ')}` : ''}
            </span>
          </span>
        }
      />
      <div className="mx-auto w-full max-w-5xl space-y-6 px-4 pb-16 md:px-6">
        <QueueControls
          queueId={q.id}
          status={q.status}
          listKind={q.listKind}
          uses140Series={q.uses140Series}
          callerIdNumber={q.callerIdNumber}
          dndScrub={q.dndScrub}
          problems={q.compliance.problems}
          canEdit={can(session, 'call_queues', 'edit')}
        />
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6" data-testid="queue-stats">
          {tiles.map(([l, n]) => (
            <div key={l} className="rounded-lg border border-neutral-200 bg-white p-3 dark:bg-surface">
              <div className="text-xs text-fg-muted">{l}</div>
              <div className="text-h3 font-semibold tabular-nums">{n.toLocaleString('en-IN')}</div>
            </div>
          ))}
        </div>
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
            <div className="h-full bg-brand-600" style={{ width: `${q.progress}%` }} />
          </div>
          <p className="mt-1 text-xs text-fg-muted">
            {q.progress}% worked. Callers: {q.members.map((m) => m.name).join(', ') || 'none yet'}
          </p>
        </div>
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white dark:bg-surface">
          <table className="w-full text-sm" data-testid="queue-items">
            <thead className="border-b border-neutral-200 text-left text-xs text-fg-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Number</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Attempts</th>
                <th className="px-3 py-2 font-medium">Last outcome</th>
                <th className="px-3 py-2 font-medium">Next try</th>
                <th className="px-3 py-2 font-medium">Caller</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="px-3 py-2">{i.leadCode ? <Link href={`/app/leads/${i.leadCode}`} className="hover:underline">{i.name}</Link> : i.name}</td>
                  <td className="px-3 py-2 font-mono text-xs">{i.maskedPhone}</td>
                  <td className="px-3 py-2">{ITEM_LABEL[i.status] ?? i.status}</td>
                  <td className="px-3 py-2 tabular-nums">{i.attempts}</td>
                  <td className="px-3 py-2">{i.lastOutcome ?? ''}</td>
                  <td className="px-3 py-2 text-xs">{fmtDate(i.nextAttemptAt)}</td>
                  <td className="px-3 py-2">{i.assignee ?? 'Anyone'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {items.length >= 200 ? <p className="px-3 py-2 text-xs text-fg-muted">Showing the first 200 numbers.</p> : null}
        </div>
      </div>
    </>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <Link href="/app/call-queues" className="inline-flex items-center gap-1 px-4 pt-4 text-ui-sm text-fg-muted hover:text-fg md:px-6">
        <ChevronLeft className="size-4" aria-hidden /> Calling lists
      </Link>
      <Suspense fallback={<TableSkeleton />}>
        <Body params={params} />
      </Suspense>
    </>
  );
}
