import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { settingsAccess } from '@/modules/admin/access';
import { BackToSettings, NoAccess, SettingsBody, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { listAllDispositions } from '@/modules/call-queues/queries';
import { DispositionsEditor } from '@/modules/calls/components/dispositions-editor';

export const metadata: Metadata = { title: 'Call outcomes' };

async function Body() {
  const access = await settingsAccess('calls');
  if (!access.allowed) return <NoAccess what="Call outcomes" />;
  const { session } = access;
  const rows = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listAllDispositions(tx));
  const canEdit = access.canEdit && session.roleKey !== 'caller' && session.roleKey !== 'agent';
  return (
    <DispositionsEditor
      canEdit={canEdit}
      rows={rows.map((r) => ({
        id: r.id,
        key: r.key,
        label: r.label,
        category: r.category,
        hotkey: r.hotkey,
        requiresFollowUp: r.requiresFollowUp,
        endsQueueItem: r.endsQueueItem,
        retryAfterMinutes: r.retryAfterMinutes,
        position: r.position,
        isActive: r.isActive,
      }))}
    />
  );
}

export default function Page() {
  return (
    <>
      <BackToSettings />
      <PageHeader
        title="Call outcomes"
        description="What callers pick after every call. Keys 1 to 9 work on the call screen. Retry minutes and Ends item drive calling list retries."
      />
      <SettingsBody>
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </SettingsBody>
    </>
  );
}
