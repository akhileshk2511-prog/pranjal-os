import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { CampaignWizard } from '@/modules/campaigns/components/campaign-wizard';
import { campaignOptions, getCampaign } from '@/modules/campaigns/queries';

export const metadata: Metadata = { title: 'Campaign' };

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  const session = await requireSession();
  if (!can(session, 'campaigns', 'view')) return <NoAccess what="Campaigns" />;
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [campaign, options] = await Promise.all([getCampaign(session, id), campaignOptions(session)]);
  if (!campaign) notFound();
  const requested = Number(sp.step);
  const step = requested >= 1 && requested <= 6 ? requested : campaign.status === 'draft' ? Math.min(campaign.wizardStep, 6) : 6;
  return (
    <CampaignWizard
      campaign={campaign}
      options={options}
      step={step}
      inboundDomain={process.env.INBOUND_EMAIL_DOMAIN ?? 'inbound.local'}
      canEdit={can(session, 'campaigns', 'edit')}
    />
  );
}

export default function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body {...props} />
    </Suspense>
  );
}
