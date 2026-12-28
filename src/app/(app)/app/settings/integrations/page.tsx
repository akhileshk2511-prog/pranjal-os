import type { Metadata } from 'next';
import { Suspense } from 'react';
import { headers } from 'next/headers';
import { PageHeader } from '@/components/app/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { withOrg } from '@/db/client';
import { settingsAccess } from '@/modules/admin/access';
import { BackToSettings, NoAccess, SettingsBody, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { IntegrationsBoard } from '@/modules/lead-sources/components/integrations-board';
import { MetaMapping } from '@/modules/lead-sources/components/meta-mapping';
import { WebhookLogs } from '@/modules/lead-sources/components/webhook-logs';
import { WhatsAppSettingsPanel } from '@/modules/whatsapp/components/whatsapp-settings';
import { whatsappSettings } from '@/modules/whatsapp/queries';
import { integrationsData, metaSetup, webhookLogs } from '@/modules/lead-sources/queries';

export const metadata: Metadata = { title: 'Integrations' };

async function Body({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const access = await settingsAccess('integrations');
  if (!access.allowed) return <NoAccess what="Integrations" />;
  const s = access.session;
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const origin = `${h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')}://${host}`;
  const [data, meta, logs, wa] = await withOrg({ orgId: s.orgId, userId: s.userId }, (tx) =>
    Promise.all([integrationsData(tx, access.canEdit), metaSetup(tx), webhookLogs(tx, { limit: 150 }), whatsappSettings(tx, s.orgId, access.canEdit)]),
  );
  return (
    <>
      <BackToSettings />
      <PageHeader title="Integrations" description="Lead sources that push into the CRM: portals, ads lead forms, tracking emails and click-to-WhatsApp." />
      <SettingsBody>
        <Tabs defaultValue={tab === 'whatsapp' ? 'whatsapp' : 'connections'}>
          <TabsList className="mb-4">
            <TabsTrigger value="connections">Connections</TabsTrigger>
            <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
            <TabsTrigger value="meta">Meta forms</TabsTrigger>
            <TabsTrigger value="logs">Webhook logs</TabsTrigger>
          </TabsList>
          <TabsContent value="connections">
            <IntegrationsBoard data={data} origin={origin} canEdit={access.canEdit} />
          </TabsContent>
          <TabsContent value="whatsapp">
            <WhatsAppSettingsPanel s={wa} origin={origin} canEdit={access.canEdit} />
          </TabsContent>
          <TabsContent value="meta">
            <MetaMapping setup={meta} canEdit={access.canEdit} />
          </TabsContent>
          <TabsContent value="logs">
            <WebhookLogs rows={logs} canEdit={access.canEdit} />
          </TabsContent>
        </Tabs>
      </SettingsBody>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
