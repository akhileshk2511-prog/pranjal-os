import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { formatCount, formatINR } from '@/lib/format';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { Tabs } from '@/modules/inspections/components/tabs';
import { propertyOptions } from '@/modules/inspections/property-sql';
import { agentOptions } from '@/modules/keys/queries';
import { MaintenanceBoard } from '@/modules/maintenance/components/maintenance-board';
import { listRequests, requestCounts } from '@/modules/maintenance/queries';
import type { MaintenanceFilter } from '@/modules/maintenance/types';

export const metadata: Metadata = { title: 'Maintenance' };

type SP = Promise<{ f?: string; id?: string }>;
const FILTERS: MaintenanceFilter[] = ['open', 'mine', 'approval', 'done', 'all'];

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  if (!can(session, 'maintenance', 'view')) return <NoAccess what="Maintenance" />;
  const sp = await searchParams;
  const f = FILTERS.includes(sp.f as MaintenanceFilter) ? (sp.f as MaintenanceFilter) : 'open';
  const canCreate = can(session, 'maintenance', 'create');
  const canEdit = can(session, 'maintenance', 'edit');
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => ({
    rows: await listRequests(tx, session, f),
    counts: await requestCounts(tx, session),
    agents: canEdit ? await agentOptions(tx) : [],
    properties: canCreate ? await propertyOptions(tx) : [],
  }));
  return (
    <>
      <PageHeader title="Maintenance" description="Repairs for managed rentals. Estimates above ₹5,000 wait for the owner’s approval; tenants and landlords see what you allow." />
      <div className="flex flex-col gap-4 px-4 pb-8 md:px-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Open" value={formatCount(data.counts.open)} />
          <StatTile label="Urgent" value={formatCount(data.counts.urgent)} />
          <StatTile label="Waiting for owner" value={formatCount(data.counts.approval)} />
          <StatTile label="Spent, last 30 days" value={formatINR(data.counts.spendPaise)} />
        </div>
        <Tabs<MaintenanceFilter>
          value={f}
          onHref={(id) => (id === 'open' ? '/app/maintenance' : `/app/maintenance?f=${id}`)}
          items={[
            { id: 'open', label: 'Open', count: data.counts.open },
            { id: 'mine', label: 'Mine' },
            { id: 'approval', label: 'Waiting for owner', count: data.counts.approval },
            { id: 'done', label: 'Done' },
            { id: 'all', label: 'All' },
          ]}
        />
        <MaintenanceBoard
          rows={data.rows}
          agents={data.agents}
          properties={data.properties}
          canCreate={canCreate}
          canEdit={canEdit}
          initialId={sp.id && /^[0-9a-f-]{36}$/i.test(sp.id) ? sp.id : undefined}
        />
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
