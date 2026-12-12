import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { FormsView } from '@/modules/cms/forms/components/forms-view';
import { listForms } from '@/modules/cms/forms/queries';

export const metadata: Metadata = { title: 'Forms' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'cms', 'view')) return <NoAccess what="Website forms" />;
  const forms = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listForms(tx));
  return <FormsView forms={forms} canEdit={can(session, 'cms', 'edit')} canSeeSubmissions={can(session, 'leads', 'view')} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Forms" description="Forms for website pages. Every reply becomes a lead, with the consent wording saved." />
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
