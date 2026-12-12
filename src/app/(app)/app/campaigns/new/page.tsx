import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { CampaignWizard } from '@/modules/campaigns/components/campaign-wizard';
import { campaignOptions } from '@/modules/campaigns/queries';

export const metadata: Metadata = { title: 'New campaign' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'campaigns', 'create')) return <NoAccess what="Campaigns" />;
  const options = await campaignOptions(session);
  return <CampaignWizard campaign={null} options={options} step={1} inboundDomain={process.env.INBOUND_EMAIL_DOMAIN ?? 'inbound.local'} canEdit />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body />
    </Suspense>
  );
}
