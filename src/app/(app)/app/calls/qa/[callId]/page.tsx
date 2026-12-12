import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ChevronLeft } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { formatDate, formatTime } from '@/lib/format';
import { QaForm } from '@/modules/calling-kpis/components/qa-form';
import { qaCall } from '@/modules/calling-kpis/qa-queries';
import { formatDuration } from '@/modules/calling-kpis/service';
import { CallInsightPanel } from '@/modules/ai/transcripts/call-insight-panel';
import { callInsight } from '@/modules/ai/transcripts/service';

export const metadata: Metadata = { title: 'Score a call' };

async function Body({ params }: { params: Promise<{ callId: string }> }) {
  const session = await requireSession();
  if (!can(session, 'calls', 'approve')) return <p className="px-6 text-ui text-fg-muted">QA scoring is for team leads and managers.</p>;
  const { callId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(callId)) notFound();
  const [call, insight] = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => Promise.all([qaCall(tx, callId), callInsight(tx, callId)]));
  if (!call) notFound();
  return (
    <div className="grid gap-4 px-4 pb-8 md:px-6 lg:grid-cols-[1fr_1.2fr]">
      <section aria-label="Call" className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-ui">
          <dt className="text-fg-muted">Caller</dt>
          <dd>{call.callerName ?? 'Unknown'}</dd>
          <dt className="text-fg-muted">Lead</dt>
          <dd>{call.leadId ? <Link className="text-primary hover:underline" href={`/app/leads/${call.leadId}`}>{call.leadName ?? 'Lead'}</Link> : call.leadName ?? 'Unknown'}</dd>
          <dt className="text-fg-muted">When</dt>
          <dd>
            {formatDate(call.startedAt)} {formatTime(call.startedAt)}
          </dd>
          <dt className="text-fg-muted">Talk time</dt>
          <dd className="tabular-nums">{formatDuration(call.talkSeconds)}</dd>
          <dt className="text-fg-muted">Outcome</dt>
          <dd>{call.disposition ?? 'Not set'}</dd>
        </dl>
        {call.hasRecording ? (
          // Recording is streamed by the session-checked calls route; provider URLs never reach the browser.
          <audio controls preload="none" src={`/api/calls/${call.callId}/recording`} className="w-full">
            Your browser cannot play this recording.
          </audio>
        ) : (
          <p className="text-ui text-fg-muted">No recording stored for this call yet.</p>
        )}
        {call.notes ? (
          <div>
            <p className="text-caption text-fg-muted">Caller notes</p>
            <p className="whitespace-pre-line text-ui">{call.notes}</p>
          </div>
        ) : null}
        {call.transcript ? (
          <div>
            <p className="text-caption text-fg-muted">Transcript</p>
            <p className="max-h-80 overflow-auto whitespace-pre-line text-ui">{call.transcript}</p>
          </div>
        ) : null}
      </section>
      <div className="flex flex-col gap-4">
        <CallInsightPanel callId={call.callId} initial={insight} />
        <QaForm callId={call.callId} initial={call.scores} initialComments={call.comments} />
      </div>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ callId: string }> }) {
  return (
    <>
      <PageHeader
        title="Score a call"
        actions={
          <Link href="/app/calls/qa" className="flex items-center gap-1 text-ui text-fg-muted hover:text-fg">
            <ChevronLeft className="size-4" /> QA scorecards
          </Link>
        }
      />
      <Suspense fallback={<div className="mx-4 h-96 animate-pulse rounded-md bg-neutral-50 md:mx-6 dark:bg-surface-raised" />}>
        <Body params={params} />
      </Suspense>
    </>
  );
}
