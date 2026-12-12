import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { ReportCatalogue } from '@/modules/reports/components/catalogue';
import { ENTITY_BY_KEY } from '@/modules/reports/custom';
import { availableReports, listSavedReports } from '@/modules/reports/run';

export const metadata: Metadata = { title: 'Reports' };

async function Body() {
  const s = await requireSession();
  if (!can(s, 'reports', 'view')) notFound();
  const list = availableReports(s);
  const saved = await listSavedReports(s);
  return (
    <>
      <PageHeader
        title="Reports"
        description={`${list.length} ready-made reports, your own custom reports, exports and schedules. Every number respects what you are allowed to see.`}
        actions={
          <>
            <Link href="/app/reports/schedules" className={buttonVariants({ variant: 'secondary' })}>Schedules</Link>
            <Link href="/app/reports/custom" className={buttonVariants({ variant: 'primary' })} data-testid="new-custom-report">New custom report</Link>
          </>
        }
      />
      <div className="grid gap-8 px-4 pb-10 md:px-6">
        {saved.length ? (
          <section className="grid gap-2" aria-labelledby="saved-reports">
            <h2 id="saved-reports" className="font-display text-h4 font-semibold">Custom reports</h2>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="saved-reports">
              {saved.map((r) => (
                <li key={r.id}>
                  <Link href={`/app/reports/saved/${r.id}`} className="block h-full rounded-md border border-border bg-surface p-3 shadow-xs hover:border-primary">
                    <span className="block font-medium text-fg">{r.name}</span>
                    <span className="block text-caption text-fg-muted">
                      {ENTITY_BY_KEY.get(r.object)?.label ?? r.object}{r.visibility === 'org' ? ', shared' : ', only you'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <ReportCatalogue reports={list} />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="grid gap-3 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-10 w-80" /><Skeleton className="h-64 w-full" /></div>}>
      <Body />
    </Suspense>
  );
}
