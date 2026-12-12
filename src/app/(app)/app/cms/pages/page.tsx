import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { PagesList } from '@/modules/cms/pages/components/pages-list';
import { listPages } from '@/modules/cms/pages/queries';

export const metadata: Metadata = { title: 'Pages' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'cms', 'view')) return <NoAccess what="Website pages" />;
  const pages = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listPages(tx));
  return <PagesList pages={pages} canCreate={can(session, 'cms', 'create')} canDelete={can(session, 'cms', 'delete')} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Pages" description="Landing pages built from blocks. Drafts autosave; publish when ready, or schedule it." />
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
