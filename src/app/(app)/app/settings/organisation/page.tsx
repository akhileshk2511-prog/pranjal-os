import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { settingsAccess } from '@/modules/admin/access';
import { BackToSettings, NoAccess, SettingsBody, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { getOrgProfile } from '@/modules/admin/org-queries';
import { OrgForm } from './org-form';

export const metadata: Metadata = { title: 'Organisation profile' };

async function Body() {
  const access = await settingsAccess('settings');
  if (!access.allowed) return <NoAccess what="The organisation profile" />;
  const profile = await getOrgProfile(access.session);
  return (
    <>
      <BackToSettings />
      <PageHeader title="Organisation profile" description="Shown on invoices, the website footer and documents." />
      <SettingsBody>
        <OrgForm profile={profile} canEdit={access.canEdit} />
      </SettingsBody>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} />}>
      <Body />
    </Suspense>
  );
}
