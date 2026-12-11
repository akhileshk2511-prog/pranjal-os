import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { listBuildings } from '@/modules/buildings/queries';
import { pmsOptions } from '@/modules/micro-markets/queries';
import { BuildingsClient } from './buildings-client';

export const metadata: Metadata = { title: 'Buildings' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'buildings', 'view')) return <NoAccess what="Buildings" />;
  const [rows, options] = await Promise.all([listBuildings(session), pmsOptions(session)]);
  return (
    <BuildingsClient
      rows={rows}
      options={options}
      canCreate={can(session, 'buildings', 'create')}
      canEdit={can(session, 'buildings', 'edit')}
      canDelete={can(session, 'buildings', 'delete')}
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={10} />}>
      <Body />
    </Suspense>
  );
}
