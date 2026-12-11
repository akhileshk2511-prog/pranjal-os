import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { settingsAccess } from '@/modules/admin/access';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { routingPageData } from '@/modules/routing/queries';
import { RuleBuilder } from '@/modules/routing/components/rule-builder';

export const metadata: Metadata = { title: 'Lead routing' };

async function Body() {
  const access = await settingsAccess('routing');
  if (!access.allowed) return <NoAccess what="Lead routing" />;
  const s = access.session;
  const data = await withOrg({ orgId: s.orgId, userId: s.userId }, (tx) => routingPageData(tx, s.orgId));
  return <RuleBuilder {...data} canEdit={access.canEdit} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body />
    </Suspense>
  );
}
