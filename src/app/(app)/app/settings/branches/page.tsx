import type { Metadata } from 'next';
import { Suspense } from 'react';
import { listBranches } from '@/modules/admin/branches-queries';
import { settingsAccess } from '@/modules/admin/access';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { BranchesClient } from './branches-client';

export const metadata: Metadata = { title: 'Branches' };

async function Body() {
  const access = await settingsAccess('settings');
  if (!access.allowed) return <NoAccess what="Branches" />;
  return <BranchesClient rows={await listBranches(access.session)} canEdit={access.canEdit} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body />
    </Suspense>
  );
}
