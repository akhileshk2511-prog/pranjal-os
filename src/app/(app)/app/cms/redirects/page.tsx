import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { RedirectsView } from '@/modules/cms/redirects/components/redirects-view';
import { listRedirects } from '@/modules/cms/redirects/queries';

export const metadata: Metadata = { title: 'Redirects' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'cms', 'view')) return <NoAccess what="Redirects" />;
  const rows = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listRedirects(tx));
  return <RedirectsView rows={rows} canEdit={can(session, 'cms', 'edit')} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Redirects" description="Send old addresses to new ones so links and search rankings keep working." />
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
