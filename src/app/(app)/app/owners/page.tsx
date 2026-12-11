import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { pmsOptions } from '@/modules/micro-markets/queries';
import { listOwners } from '@/modules/owners/queries';
import { OwnersClient } from './owners-client';

export const metadata: Metadata = { title: 'Owners and landlords' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'owners', 'view')) return <NoAccess what="Owners and landlords" />;
  const [rows, options] = await Promise.all([listOwners(session), pmsOptions(session)]);
  return (
    <OwnersClient
      rows={rows}
      options={options}
      currentUserId={session.userId}
      canCreate={can(session, 'owners', 'create')}
      canEdit={can(session, 'owners', 'edit')}
      canDelete={can(session, 'owners', 'delete')}
      canCreateProperty={can(session, 'properties', 'create')}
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
