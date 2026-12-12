import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { formatCount } from '@/lib/format';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { Tabs } from '@/modules/inspections/components/tabs';
import { propertyOptions } from '@/modules/inspections/property-sql';
import { KeysBoard } from '@/modules/keys/components/keys-board';
import { agentOptions, keyCounts, listKeys } from '@/modules/keys/queries';
import type { KeyFilter } from '@/modules/keys/types';

export const metadata: Metadata = { title: 'Keys' };

type SP = Promise<{ f?: string; q?: string }>;
const FILTERS: KeyFilter[] = ['all', 'out', 'overdue', 'in_office', 'mine'];

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  if (!can(session, 'keys', 'view')) return <NoAccess what="Keys" />;
  const sp = await searchParams;
  const f = FILTERS.includes(sp.f as KeyFilter) ? (sp.f as KeyFilter) : 'all';
  const q = (sp.q ?? '').slice(0, 60);
  const canCreate = can(session, 'keys', 'create');
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => ({
    rows: await listKeys(tx, session, f, q),
    counts: await keyCounts(tx, session),
    agents: can(session, 'keys', 'edit') ? await agentOptions(tx) : [],
    properties: canCreate ? await propertyOptions(tx) : [],
  }));
  const href = (id: KeyFilter) => {
    const p = new URLSearchParams({ ...(id !== 'all' ? { f: id } : {}), ...(q ? { q } : {}) }).toString();
    return p ? `/app/keys?${p}` : '/app/keys';
  };
  return (
    <>
      <PageHeader title="Keys" description="Every key set, who has it and when it is due back. Overdue keys alert the holder and whoever handed them out." />
      <div className="flex flex-col gap-4 px-4 pb-8 md:px-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Key sets" value={formatCount(data.counts.total)} />
          <StatTile label="In office" value={formatCount(data.counts.inOffice)} />
          <StatTile label="Out now" value={formatCount(data.counts.out)} />
          <StatTile label="Overdue" value={formatCount(data.counts.overdue)} hint={data.counts.overdue ? 'Chase these first' : 'All on time'} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs<KeyFilter>
            value={f}
            onHref={href}
            items={[
              { id: 'all', label: 'All' },
              { id: 'out', label: 'Out', count: data.counts.out },
              { id: 'overdue', label: 'Overdue', count: data.counts.overdue },
              { id: 'in_office', label: 'In office' },
              { id: 'mine', label: 'With me' },
            ]}
          />
          <form action="/app/keys" className="flex gap-2" role="search">
            {f !== 'all' ? <input type="hidden" name="f" value={f} /> : null}
            <input name="q" defaultValue={q} placeholder="Tag, building or label" aria-label="Search keys" className="h-9 w-56 rounded-sm border border-border bg-surface px-3 text-ui max-md:h-11" />
          </form>
        </div>
        <KeysBoard rows={data.rows} agents={data.agents} me={session.userId} canEdit={can(session, 'keys', 'edit')} canCreate={canCreate} properties={data.properties} />
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <Suspense
        fallback={
          <div className="flex flex-col gap-2 px-4 pt-6 md:px-6">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
