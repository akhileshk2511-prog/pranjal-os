import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { SettingsView } from '@/modules/cms/settings/components/settings-view';
import { settingsForEdit } from '@/modules/cms/settings/queries';

export const metadata: Metadata = { title: 'Site settings' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'cms', 'view')) return <NoAccess what="Site settings" />;
  const settings = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => settingsForEdit(tx));
  return <SettingsView initial={settings} canEdit={can(session, 'cms', 'edit')} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Site settings" description="Contact details, social links and the notice bar for the public website." />
      <div className="mx-auto w-full max-w-4xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
