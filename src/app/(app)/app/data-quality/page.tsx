import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { IssueActions } from '@/modules/ai/data-quality/components/issue-actions';
import { findIssues, groupIssues } from '@/modules/ai/data-quality/service';

export const metadata: Metadata = { title: 'Data quality' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'leads', 'view') && !can(session, 'listings', 'view')) notFound();
  const groups = groupIssues(await findIssues(session));
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <div className="grid gap-6" data-testid="dq-groups">
      <p className="text-ui text-fg-muted" data-testid="dq-total">
        {total ? `${total} suggestions. Nothing changes until you press a button.` : 'All clean. Nothing to fix right now.'}
      </p>
      {groups.map((g) => (
        <section key={g.kind} aria-label={g.label} className="grid gap-2" data-testid={`dq-${g.kind}`}>
          <h2 className="text-h5 font-semibold">{g.label} <span className="text-fg-muted">({g.items.length})</span></h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {g.items.slice(0, 25).map((i) => (
              <li key={i.key} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="dq-item">
                <div className="min-w-0 flex-1">
                  <Link href={i.href} className="font-medium text-fg hover:underline">{i.title}</Link>
                  <p className="text-caption text-fg-muted">{i.detail}</p>
                </div>
                <IssueActions issueKey={i.key} fixContactId={i.fix?.value} fixLabel={i.fix?.label} />
              </li>
            ))}
          </ul>
          {g.items.length > 25 ? <p className="text-caption text-fg-muted">And {g.items.length - 25} more.</p> : null}
        </section>
      ))}
    </div>
  );
}

export default function DataQualityPage() {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader title="Data quality" description="Duplicates, missing facts and untidy numbers that make matching and reports worse. Fix them in a click or dismiss." />
      <div className="px-4 pb-10 md:px-6">
        <Suspense fallback={<div className="grid gap-2"><Skeleton className="h-6 w-80" /><Skeleton className="h-64 w-full" /></div>}>
          <Body />
        </Suspense>
      </div>
    </div>
  );
}
