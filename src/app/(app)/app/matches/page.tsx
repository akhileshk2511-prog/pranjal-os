import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { MatchesPanel } from '@/modules/matching/components';
import { matchOverview, resolveMatchSubject } from '@/modules/matching/queries';

export const metadata: Metadata = { title: 'Matches' };

type Search = Promise<{ listing?: string; lead?: string; by?: string }>;

const INTENT: Record<string, string> = { buy: 'Buyer', rent: 'Tenant', invest: 'Investor', lease: 'Commercial lease', sell: 'Seller', let_out: 'Landlord' };

async function Body({ searchParams }: { searchParams: Search }) {
  const [sp, session] = await Promise.all([searchParams, requireSession()]);
  if (!can(session, 'matching', 'view')) return <NoAccess what="Matches" />;
  const ctx = { orgId: session.orgId, userId: session.userId };

  const focusSide = sp.listing ? 'listing' : sp.lead ? 'requirement' : null;
  if (focusSide) {
    const code = (sp.listing ?? sp.lead ?? '').trim();
    const subject = await withOrg(ctx, (tx) => resolveMatchSubject(tx, focusSide, code));
    return (
      <>
        <PageHeader
          title={subject ? `Matches for ${subject.code}` : 'Matches'}
          description={subject ? subject.label : `Nothing found with the code ${code}.`}
          actions={
            <Link href={`/app/matches?by=${focusSide}`} className="text-ui text-primary underline-offset-2 hover:underline">
              All matches
            </Link>
          }
        />
        <div className="px-4 pb-8 md:px-6">
          {subject ? (
            focusSide === 'listing' ? <MatchesPanel listingId={subject.id} /> : <MatchesPanel requirementId={subject.id} />
          ) : (
            <EmptyState title="Not found" description="Check the listing or lead code and try again." />
          )}
        </div>
      </>
    );
  }

  const side = sp.by === 'requirement' ? 'requirement' : 'listing';
  const rows = await withOrg(ctx, (tx) => matchOverview(tx, side, 60));
  const tab = (s: 'listing' | 'requirement', label: string) => (
    <Link
      href={`/app/matches?by=${s}`}
      aria-current={side === s ? 'page' : undefined}
      className={cn('rounded-sm px-3 py-1.5 text-ui font-medium', side === s ? 'bg-brand-50 text-brand-700 dark:bg-surface-raised' : 'text-fg-muted hover:text-fg')}
    >
      {label}
    </Link>
  );
  return (
    <>
      <PageHeader title="Matches" description="Listings and requirements that fit each other, scored on budget, area, size and terms." />
      <div className="flex flex-col gap-4 px-4 pb-8 md:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav className="flex gap-1" aria-label="Match view">
            {tab('listing', 'By listing')}
            {tab('requirement', 'By buyer or tenant')}
          </nav>
          <form action="/app/matches" className="flex items-center gap-2">
            <label htmlFor="match-code" className="sr-only">
              {side === 'listing' ? 'Listing code' : 'Lead code'}
            </label>
            <input
              id="match-code"
              name={side === 'listing' ? 'listing' : 'lead'}
              placeholder={side === 'listing' ? 'Listing code, e.g. PP-R-1001' : 'Lead code, e.g. L-10001'}
              className="h-9 w-64 rounded-sm border border-border bg-surface px-3 text-ui"
            />
          </form>
        </div>
        {rows.length === 0 ? (
          <EmptyState title="No matches yet" description="Matches appear as soon as listings and buyer or tenant requirements overlap." />
        ) : (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-ui" data-testid="match-overview">
              <thead className="bg-surface-muted text-left text-caption text-fg-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">{side === 'listing' ? 'Listing' : 'Buyer or tenant'}</th>
                  <th className="px-3 py-2 font-medium">Strong</th>
                  <th className="px-3 py-2 font-medium">Good</th>
                  <th className="px-3 py-2 font-medium">Fair</th>
                  <th className="px-3 py-2 font-medium">Best score</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-border hover:bg-surface-muted/60">
                    <td className="px-3 py-2">
                      <Link href={`/app/matches?${side === 'listing' ? 'listing' : 'lead'}=${encodeURIComponent(r.code)}`} className="font-medium text-fg hover:text-primary">
                        <span className="tabular-nums text-fg-muted">{r.code}</span> {r.label}
                      </Link>
                      {r.sub && <div className="text-caption text-fg-muted">{side === 'listing' ? r.sub : (INTENT[r.sub] ?? r.sub)}</div>}
                    </td>
                    <td className="px-3 py-2">{r.strong ? <Badge variant="success">{r.strong}</Badge> : <span className="text-fg-muted">0</span>}</td>
                    <td className="px-3 py-2 tabular-nums">{r.good}</td>
                    <td className="px-3 py-2 tabular-nums">{r.fair}</td>
                    <td className="px-3 py-2 tabular-nums">{r.best}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<TableSkeleton rows={10} />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
