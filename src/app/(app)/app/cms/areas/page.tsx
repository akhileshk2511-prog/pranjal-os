import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { StatusBadge } from '@/modules/cms/blog/components/status-badge';
import { listAreas, listBuildingsForContent } from '@/modules/cms/areas/queries';

export const metadata: Metadata = { title: 'Areas and buildings' };

type SP = Promise<{ tab?: string; q?: string }>;
const tab = (on: boolean) => cn('rounded-xs px-3 py-1 whitespace-nowrap', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const which = sp.tab === 'buildings' ? 'buildings' : 'areas';
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 60) : '';
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex rounded-sm border border-border p-0.5 text-ui" aria-label="Content type">
          <Link href="/app/cms/areas" className={tab(which === 'areas')} aria-current={which === 'areas' ? 'page' : undefined}>Area guides</Link>
          <Link href="/app/cms/areas?tab=buildings" className={tab(which === 'buildings')} aria-current={which === 'buildings' ? 'page' : undefined}>Buildings</Link>
        </nav>
        <form action="/app/cms/areas" className="flex gap-2">
          {which === 'buildings' ? <input type="hidden" name="tab" value="buildings" /> : null}
          <input name="q" defaultValue={q} placeholder={which === 'areas' ? 'Search areas' : 'Search buildings'} aria-label="Search" className="h-9 w-64 rounded-sm border border-border bg-surface px-3 text-ui" />
        </form>
      </div>
      {which === 'areas' ? <AreasTable rows={await listAreas(session, q)} /> : <BuildingsTable rows={await listBuildingsForContent(session, q)} />}
    </>
  );
}

function AreasTable({ rows }: { rows: Awaited<ReturnType<typeof listAreas>> }) {
  if (!rows.length) return <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted">No areas match.</p>;
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-ui" data-testid="areas-table">
        <thead className="bg-neutral-50 text-left text-caption text-fg-muted">
          <tr><th className="px-3 py-2">Area</th><th className="px-3 py-2">Guide</th><th className="px-3 py-2">Sections</th><th className="px-3 py-2">FAQs</th><th className="px-3 py-2">Facts checked</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.microMarketId} className="border-t border-border hover:bg-neutral-50">
              <td className="px-3 py-2">
                <Link href={`/app/cms/areas/${r.microMarketId}`} className="font-medium text-fg hover:underline">{r.name}</Link>
                {r.parentName ? <span className="block text-caption text-fg-muted">in {r.parentName}</span> : null}
              </td>
              <td className="px-3 py-2">{r.status ? <StatusBadge status={r.status} /> : <Badge>No guide yet</Badge>}</td>
              <td className="px-3 py-2">{r.sections}</td>
              <td className="px-3 py-2">{r.faqs}</td>
              <td className="px-3 py-2">{r.lastReviewedAt ? formatDate(r.lastReviewedAt) : <span className="text-fg-muted">Never</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BuildingsTable({ rows }: { rows: Awaited<ReturnType<typeof listBuildingsForContent>> }) {
  if (!rows.length) return <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted">No buildings match.</p>;
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-ui" data-testid="buildings-table">
        <thead className="bg-neutral-50 text-left text-caption text-fg-muted">
          <tr><th className="px-3 py-2">Building</th><th className="px-3 py-2">Area</th><th className="px-3 py-2">On the site</th><th className="px-3 py-2">Description</th><th className="px-3 py-2">Live listings</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-border hover:bg-neutral-50">
              <td className="px-3 py-2"><Link href={`/app/cms/areas/buildings/${r.id}`} className="font-medium text-fg hover:underline">{r.name}</Link></td>
              <td className="px-3 py-2">{r.localityName}</td>
              <td className="px-3 py-2">{r.isPublished ? <Badge variant="success">Yes</Badge> : <Badge>No</Badge>}</td>
              <td className="px-3 py-2">{r.hasDescription ? 'Written' : <span className="text-warning-text">Missing</span>}</td>
              <td className="px-3 py-2">{r.listings}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title="Areas and buildings" description="The written parts of area guides and building pages. Rents, prices and listings on those pages update on their own." />
      <div className="px-4 pb-8 md:px-6">
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <Body searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
