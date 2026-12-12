import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ChevronLeft } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { qaBand } from '@/modules/calling-kpis/qa';
import { qaCalls } from '@/modules/calling-kpis/qa-queries';
import { formatDuration } from '@/modules/calling-kpis/service';

export const metadata: Metadata = { title: 'QA scorecards' };

async function Body({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await requireSession();
  if (!can(session, 'calls', 'approve')) return <p className="px-6 text-ui text-fg-muted">QA scoring is for team leads and managers.</p>;
  const tab = (await searchParams).tab === 'scored' ? 'scored' : 'pending';
  const rows = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => qaCalls(tx, tab));
  return (
    <div className="flex flex-col gap-3 px-4 pb-8 md:px-6">
      <nav className="flex w-fit rounded-sm border border-border p-0.5 text-ui" aria-label="QA tabs">
        {(['pending', 'scored'] as const).map((t) => (
          <Link
            key={t}
            href={t === 'pending' ? '/app/calls/qa' : '/app/calls/qa?tab=scored'}
            aria-current={tab === t ? 'page' : undefined}
            className={cn('rounded-xs px-3 py-1', tab === t ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg')}
          >
            {t === 'pending' ? 'To review' : 'Scored'}
          </Link>
        ))}
      </nav>
      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full text-ui">
          <thead>
            <tr className="border-b border-border text-left text-caption text-fg-muted">
              <th className="px-3 py-2 font-normal">When</th>
              <th className="px-3 py-2 font-normal">Caller</th>
              <th className="px-3 py-2 font-normal">Lead</th>
              <th className="px-3 py-2 font-normal">Outcome</th>
              <th className="px-3 py-2 text-right font-normal">Talk</th>
              <th className="px-3 py-2 font-normal">{tab === 'scored' ? 'Score' : 'Recording'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.callId} className="border-b border-border last:border-0 hover:bg-neutral-50 dark:hover:bg-surface-raised" data-testid="qa-row">
                <td className="px-3 py-2">
                  <Link href={`/app/calls/qa/${r.callId}`} className="text-primary hover:underline">
                    {formatDate(r.startedAt)} {formatTime(r.startedAt)}
                  </Link>
                </td>
                <td className="px-3 py-2">{r.callerName ?? 'Unknown'}</td>
                <td className="px-3 py-2">{r.leadName ?? 'Unknown'}</td>
                <td className="px-3 py-2">{r.disposition ?? 'Not set'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatDuration(r.talkSeconds)}</td>
                <td className="px-3 py-2">
                  {tab === 'scored' && r.total !== null ? (
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">{r.total}%</span>
                      <Badge variant={qaBand(r.total).tone}>{qaBand(r.total).label}</Badge>
                      <span className="text-caption text-fg-muted">{r.reviewerName ?? 'AI'}</span>
                    </span>
                  ) : r.hasRecording ? (
                    'Available'
                  ) : (
                    <span className="text-fg-muted">Not yet</span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-fg-muted">
                  {tab === 'scored' ? 'No scored calls yet.' : 'No connected calls waiting for review.'}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return (
    <>
      <PageHeader
        title="QA scorecards"
        description="Score connected calls against the checklist and coach from the results."
        actions={
          <Link href="/app/calls" className="flex items-center gap-1 text-ui text-fg-muted hover:text-fg">
            <ChevronLeft className="size-4" /> Calling floor
          </Link>
        }
      />
      <Suspense fallback={<div className="mx-4 h-64 animate-pulse rounded-md bg-neutral-50 md:mx-6 dark:bg-surface-raised" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </>
  );
}
