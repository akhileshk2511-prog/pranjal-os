import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Gauge, ListChecks, Phone, Zap } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { scopeFor } from '@/lib/rbac';
import { TargetsCard } from '@/modules/calling-kpis/components/targets-card';
import { floorToday } from '@/modules/calling-kpis/queries';
import { loadFloorHome } from '@/modules/dialer/setup';

export const metadata: Metadata = { title: 'Calling floor' };

async function Body() {
  const session = await requireSession();
  const [queues, me] = await Promise.all([
    loadFloorHome(session),
    withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => floorToday(tx, new Date(), session.userId)),
  ]);
  const manager = (scopeFor(session, 'calls', 'view') ?? 'own') !== 'own';
  return (
    <>
      <PageHeader
        title="Calling floor"
        description="Pick a queue and work it with the keyboard. Space to call, 1 to 9 for the outcome."
        actions={
          <div className="flex gap-2">
            {manager ? (
              <>
                <Button asChild variant="secondary" size="sm">
                  <Link href="/app/calls/wallboard">
                    <Gauge className="size-4" /> Wallboard
                  </Link>
                </Button>
                <Button asChild variant="secondary" size="sm">
                  <Link href="/app/calls/qa">
                    <ListChecks className="size-4" /> QA scorecards
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        }
      />
      <div className="grid gap-4 px-4 pb-8 md:px-6 lg:grid-cols-[1fr_340px]">
        <section aria-label="My queues" className="flex flex-col gap-3">
          {queues.length === 0 ? (
            <p className="rounded-md border border-dashed border-border p-6 text-ui text-fg-muted">
              No active queues for you yet. A manager can build one from a saved list and add you to it.
            </p>
          ) : null}
          {queues.map((q) => {
            const pct = q.total ? Math.round((q.done / q.total) * 100) : 0;
            return (
              <article key={q.id} className="rounded-md border border-border bg-surface p-4" data-testid="queue-card" data-queue={q.name}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-h4 font-semibold">{q.name}</h2>
                    <p className="text-ui text-fg-muted">
                      {q.listKind === 'cold' ? 'Cold list (140-series, calling hours apply)' : 'Enquired leads'} · {q.mode === 'power' ? 'Power dialer' : 'Preview dialer'}
                      {q.status === 'paused' ? ' · Paused by manager' : ''}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button asChild variant="secondary" size="sm">
                      <Link href={`/app/calls/session/${q.id}?mode=preview`} prefetch>
                        <Phone className="size-4" /> Preview
                      </Link>
                    </Button>
                    <Button asChild size="sm">
                      <Link href={`/app/calls/session/${q.id}?mode=power`} prefetch data-testid="start-power">
                        <Zap className="size-4" /> Power dial
                      </Link>
                    </Button>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-surface-raised">
                    <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-ui font-semibold tabular-nums" data-testid="queue-progress">
                    {q.done}/{q.total}
                  </span>
                </div>
                <p className="mt-1 text-caption text-fg-muted">
                  {q.dueNow} ready to dial now{q.myCallbacks ? ` · ${q.myCallbacks} callbacks scheduled for you` : ''}
                  {q.dailyTarget ? ` · your target ${q.dailyTarget} dials a day` : ''}
                </p>
              </article>
            );
          })}
        </section>
        {me[0] ? <TargetsCard me={me[0]} /> : null}
      </div>
    </>
  );
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 md:px-6">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-28 animate-pulse rounded-md bg-neutral-50 dark:bg-surface-raised" />
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Body />
    </Suspense>
  );
}
