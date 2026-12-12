import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatDate, formatINRRange } from '@/lib/format';
import { assertCan } from '@/lib/rbac';
import { STATUS_DOT } from '@/modules/inventory/components/status-style';
import { absorption, UNIT_STATUS_LABEL, UNIT_STATUSES } from '@/modules/inventory/service';
import { listProjects } from '@/modules/projects/queries';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'New projects' };

const STATUS_LABEL: Record<string, string> = {
  pre_launch: 'Pre-launch', launched: 'Launched', under_construction: 'Under construction', ready: 'Ready to move', completed: 'Completed',
};

async function Body() {
  const session = await requireSession();
  assertCan(session, 'projects', 'view');
  const rows = await listProjects(session);
  return (
    <>
      <PageHeader title="New projects" description="Live inventory for every project you sell. Open a project to hold units for clients." />
      <div className="grid gap-4 px-4 pb-8 md:grid-cols-2 md:px-6" data-testid="project-list">
        {rows.map((p) => {
          const pct = absorption(p.counts);
          return (
            <Link key={p.id} href={`/app/projects/${p.id}/inventory`} className="group flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 transition-shadow hover:shadow-md" data-testid="project-card">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate font-display text-h3 font-semibold group-hover:text-primary">{p.name}</h2>
                  <p className="text-caption text-fg-muted">
                    {p.microMarketName}
                    {p.developerName ? `, ${p.developerName}` : ''}
                  </p>
                </div>
                <Badge variant="neutral">{STATUS_LABEL[p.status] ?? p.status}</Badge>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-neutral-100" aria-hidden>
                {UNIT_STATUSES.map((s) => (p.counts[s] ? <span key={s} className={cn(STATUS_DOT[s], 'h-full border-0')} style={{ width: `${(p.counts[s] / Math.max(1, p.totalUnits)) * 100}%` }} /> : null))}
              </div>
              <p className="flex flex-wrap gap-x-3 gap-y-1 text-caption text-fg-muted">
                {UNIT_STATUSES.filter((s) => p.counts[s]).map((s) => (
                  <span key={s}>
                    {UNIT_STATUS_LABEL[s]} <span className="font-semibold text-fg tabular-nums">{p.counts[s]}</span>
                  </span>
                ))}
              </p>
              <dl className="grid grid-cols-3 gap-2 text-caption">
                <div>
                  <dt className="text-fg-muted">Units</dt>
                  <dd className="font-semibold">{p.totalUnits} in {p.towers} {p.towers === 1 ? 'tower' : 'towers'}</dd>
                </div>
                <div>
                  <dt className="text-fg-muted">Sold or booked</dt>
                  <dd className="font-semibold">{pct}%</dd>
                </div>
                <div>
                  <dt className="text-fg-muted">Possession</dt>
                  <dd className="font-semibold">{p.possessionDate ? formatDate(p.possessionDate) : 'Not set'}</dd>
                </div>
              </dl>
              <p className="text-caption text-fg-muted">
                {p.priceFromPaise && p.priceToPaise ? `${formatINRRange(p.priceFromPaise, p.priceToPaise)}. ` : ''}
                MahaRERA {p.reraNumbers.length ? p.reraNumbers.join(', ') : 'not added yet'}
              </p>
            </Link>
          );
        })}
        {!rows.length && <p className="text-ui text-fg-muted">No projects yet.</p>}
      </div>
    </>
  );
}

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense fallback={<div className="grid gap-4 px-4 pt-6 md:grid-cols-2 md:px-6"><Skeleton className="h-48" /><Skeleton className="h-48" /></div>}>
        <Body />
      </Suspense>
    </div>
  );
}
