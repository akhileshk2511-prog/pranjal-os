import type { Metadata } from 'next';
import { Suspense } from 'react';
import { settingsAccess } from '@/modules/admin/access';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { listTeams } from '@/modules/admin/teams-queries';
import { userFormOptions } from '@/modules/admin/users-queries';
import { TeamsClient } from './teams-client';

export const metadata: Metadata = { title: 'Teams' };

async function Body() {
  const access = await settingsAccess('users');
  if (!access.allowed) return <NoAccess what="Teams" />;
  const [teams, options] = await Promise.all([listTeams(access.session), userFormOptions(access.session)]);
  return <TeamsClient teams={teams} people={options.managers} branches={options.branches} canEdit={access.canEdit} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body />
    </Suspense>
  );
}
