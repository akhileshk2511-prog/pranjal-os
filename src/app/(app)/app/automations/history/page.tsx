import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { RunList } from '@/modules/workflows/components/run-list';
import { listRuns, type RunRow } from '@/modules/workflows/queries';

export const metadata: Metadata = { title: 'Automation runs' };

type SP = Promise<{ q?: string; status?: string }>;
const STATUSES: { key: RunRow['status'] | ''; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'waiting', label: 'Waiting' },
  { key: 'completed', label: 'Finished' },
  { key: 'failed', label: 'Failed' },
  { key: 'cancelled', label: 'Stopped' },
];

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  if (!can(session, 'automation', 'view')) return <NoAccess what="Automations" />;
  const sp = await searchParams;
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 60) : '';
  const status = STATUSES.find((s) => s.key && s.key === sp.status)?.key || undefined;
  const runs = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listRuns(tx, { q, status, limit: 100 }));
  const href = (st: string) => {
    const p = new URLSearchParams(Object.entries({ q, status: st }).filter((e) => !!e[1]));
    return `/app/automations/history${p.size ? `?${p}` : ''}`;
  };
  return (
    <div className="flex flex-col gap-3 px-4 pb-8 md:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex rounded-sm border border-border p-0.5 text-ui" aria-label="Run status">
          {STATUSES.map((s) => (
            <Link key={s.key || 'all'} href={href(s.key)} className={cn('rounded-xs px-3 py-1', (status ?? '') === s.key ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg')}>{s.label}</Link>
          ))}
        </nav>
        <form action="/app/automations/history" className="ml-auto">
          {status && <input type="hidden" name="status" value={status} />}
          <input name="q" defaultValue={q} placeholder="Contact name or lead code" aria-label="Search runs" className="h-9 w-64 rounded-sm border border-border bg-surface px-3 text-ui" />
        </form>
      </div>
      <RunList runs={runs} showWorkflow />
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader title="Automation runs" description="Every step each automation took for each contact, newest first." />
      <Suspense fallback={<div className="px-4 md:px-6"><Skeleton className="h-64 w-full" /></div>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
