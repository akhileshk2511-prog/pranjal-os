import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { can } from '@/lib/rbac';
import { settingsAccess } from '@/modules/admin/access';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { PrivacySettings } from '@/modules/privacy/components/privacy-settings';
import { consentSummary, listRequests, recentConsentEvents, requestDueDays, retentionMonths } from '@/modules/privacy/service';

export const metadata: Metadata = { title: 'Privacy and consent' };

async function Body() {
  const access = await settingsAccess('contacts', 'export');
  if (!access.allowed || !can(access.session, 'contacts', 'export')) return <NoAccess what="Privacy requests" />;
  const s = access.session;
  const data = await withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => ({
    requests: await listRequests(tx),
    summary: await consentSummary(tx),
    events: await recentConsentEvents(tx, 30),
  }));
  return (
    <PrivacySettings
      {...data}
      canLog={access.canEdit}
      canApprove={can(s, 'contacts', 'approve')}
      dueDays={requestDueDays()}
      retention={{ months: retentionMonths(), autoErase: process.env.RETENTION_AUTO_ERASE === 'true' }}
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body />
    </Suspense>
  );
}
