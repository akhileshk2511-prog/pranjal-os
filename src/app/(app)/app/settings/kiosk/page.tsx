import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { can } from '@/lib/rbac';
import { settingsAccess } from '@/modules/admin/access';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { KioskSettings } from '@/modules/walkins/components/kiosk-settings';
import { listBranches, listKioskDevices } from '@/modules/walkins/queries';

export const metadata: Metadata = { title: 'Kiosk' };

async function Body() {
  const access = await settingsAccess('walk_ins', 'create');
  if (!access.allowed) return <NoAccess what="Kiosk devices" />;
  const s = access.session;
  const { devices, branches } = await withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => ({ devices: await listKioskDevices(tx), branches: await listBranches(tx) }));
  return <KioskSettings devices={devices} branches={branches} canEdit={access.canEdit && can(s, 'settings', 'edit')} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body />
    </Suspense>
  );
}
