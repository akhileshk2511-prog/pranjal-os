import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { requireSession } from '@/lib/auth';
import { BackToSettings, SettingsBody, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { getMyProfile } from '@/modules/admin/users-queries';
import { ProfileClient } from './profile-client';

export const metadata: Metadata = { title: 'Your profile' };

async function Body() {
  const session = await requireSession();
  const me = await getMyProfile(session);
  return (
    <>
      <BackToSettings />
      <PageHeader title="Your profile" description={`${me.roleName}, ${session.orgName}`} />
      <SettingsBody className="max-w-3xl">
        <ProfileClient me={me} />
      </SettingsBody>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Body />
    </Suspense>
  );
}
