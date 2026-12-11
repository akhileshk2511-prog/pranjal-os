import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { pmsOptions } from '@/modules/micro-markets/queries';
import { listProperties } from '@/modules/properties/queries';
import { PropertiesClient } from './properties-client';

export const metadata: Metadata = { title: 'Properties' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'properties', 'view')) return <NoAccess what="Properties" />;
  const [rows, options] = await Promise.all([listProperties(session), pmsOptions(session)]);
  return <PropertiesClient rows={rows} markets={options.markets} showOwners={can(session, 'owners', 'view')} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={10} />}>
      <Body />
    </Suspense>
  );
}
