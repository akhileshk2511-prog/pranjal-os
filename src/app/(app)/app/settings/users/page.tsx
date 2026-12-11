import type { Metadata } from 'next';
import { Suspense } from 'react';
import { settingsAccess } from '@/modules/admin/access';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { listUsers, userFormOptions } from '@/modules/admin/users-queries';
import { can } from '@/lib/rbac';
import { UsersClient } from './users-client';

export const metadata: Metadata = { title: 'People' };

async function Body() {
  const access = await settingsAccess('users');
  if (!access.allowed) return <NoAccess what="People and roles" />;
  const [rows, options] = await Promise.all([listUsers(access.session), userFormOptions(access.session)]);
  return (
    <UsersClient
      rows={rows}
      options={options}
      canEdit={access.canEdit}
      canCreate={can(access.session, 'users', 'create')}
      selfId={access.session.userId}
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
