import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { MenuEditor } from '@/modules/cms/menus/components/menu-editor';
import { menusForEdit } from '@/modules/cms/menus/queries';
import { livePagePaths } from '@/modules/cms/pages/queries';

export const metadata: Metadata = { title: 'Menus' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'cms', 'view')) return <NoAccess what="Website menus" />;
  const [menus, pages] = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => [await menusForEdit(tx), await livePagePaths(tx)] as const);
  return <MenuEditor {...menus} pages={pages} canEdit={can(session, 'cms', 'edit')} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Menus" description="The website header and footer links." />
      <div className="mx-auto w-full max-w-4xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
