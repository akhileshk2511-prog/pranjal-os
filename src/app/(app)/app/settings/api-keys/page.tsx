import type { Metadata } from 'next';
import { Suspense } from 'react';
import { settingsAccess } from '@/modules/admin/access';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { listApiKeys } from '@/modules/api-keys/queries';
import { ApiKeysClient } from './api-keys-client';

export const metadata: Metadata = { title: 'API keys' };

async function Body() {
  const access = await settingsAccess('api_keys', 'create');
  if (!access.allowed) return <NoAccess what="API keys" />;
  const keys = await listApiKeys(access.session);
  return <ApiKeysClient keys={keys} canEdit={access.canEdit} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body />
    </Suspense>
  );
}
