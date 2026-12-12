import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { Tabs } from '@/modules/inspections/components/tabs';
import { InspectionsList } from '@/modules/inspections/components/inspections-list';
import { NewInspection } from '@/modules/inspections/components/new-inspection';
import { propertyOptions } from '@/modules/inspections/property-sql';
import { inspectorOptions, listInspections } from '@/modules/inspections/queries';

export const metadata: Metadata = { title: 'Inspections' };

type SP = Promise<{ f?: string; new?: string }>;
type F = 'open' | 'move_in' | 'move_out' | 'all';

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  if (!can(session, 'leases', 'view')) return <NoAccess what="Inspections" />;
  const sp = await searchParams;
  const f: F = sp.f === 'move_in' || sp.f === 'move_out' || sp.f === 'all' ? sp.f : 'open';
  const canCreate = can(session, 'leases', 'create');
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => ({
    rows: await listInspections(tx, session, f === 'open' ? { open: true } : f === 'all' ? {} : { kind: f }),
    properties: canCreate ? await propertyOptions(tx) : [],
    inspectors: canCreate ? await inspectorOptions(tx) : [],
  }));
  return (
    <>
      <PageHeader
        title="Inspections"
        description="Move-in and move-out condition reports with photos, room by room. The move-out compares itself with the move-in and suggests deposit deductions."
        actions={canCreate ? <NewInspection properties={data.properties} inspectors={data.inspectors} me={session.userId} defaultOpen={sp.new === '1'} /> : null}
      />
      <div className="flex flex-col gap-4 px-4 pb-8 md:px-6">
        <Tabs<F>
          value={f}
          onHref={(id) => (id === 'open' ? '/app/inspections' : `/app/inspections?f=${id}`)}
          items={[
            { id: 'open', label: 'Open' },
            { id: 'move_in', label: 'Move-in' },
            { id: 'move_out', label: 'Move-out' },
            { id: 'all', label: 'All' },
          ]}
        />
        <InspectionsList rows={data.rows} />
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-4xl">
      <Suspense
        fallback={
          <div className="flex flex-col gap-2 px-4 pt-6 md:px-6">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
