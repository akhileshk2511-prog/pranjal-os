import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { CampaignsList } from '@/modules/campaigns/components/campaigns-list';
import { listCampaigns } from '@/modules/campaigns/queries';

export const metadata: Metadata = { title: 'Campaigns' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'campaigns', 'view')) return <NoAccess what="Campaigns" />;
  const rows = await listCampaigns(session);
  return <CampaignsList rows={rows} canCreate={can(session, 'campaigns', 'create')} canDelete={can(session, 'campaigns', 'delete')} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} />}>
      <Body />
    </Suspense>
  );
}
