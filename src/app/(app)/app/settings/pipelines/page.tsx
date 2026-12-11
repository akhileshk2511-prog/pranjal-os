import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { settingsAccess } from '@/modules/admin/access';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { PipelineSettings } from '@/modules/pipelines/components/pipeline-settings';
import { listLostReasons, listPipelines } from '@/modules/pipelines/queries';

export const metadata: Metadata = { title: 'Pipelines and stages' };

async function Body() {
  const access = await settingsAccess('settings');
  if (!access.allowed) return <NoAccess what="Pipelines" />;
  const { session } = access;
  const { pipelines, reasons } = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => ({
    pipelines: await listPipelines(tx),
    reasons: await listLostReasons(tx, true),
  }));
  return <PipelineSettings pipelines={pipelines} lostReasons={reasons} canEdit={access.canEdit} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body />
    </Suspense>
  );
}
