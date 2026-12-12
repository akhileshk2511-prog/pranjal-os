import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { BroadcastWizard } from '@/modules/broadcasts/components/broadcast-wizard';
import { audienceOptions, broadcastTemplates } from '@/modules/broadcasts/queries';

export const metadata: Metadata = { title: 'New broadcast' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'broadcasts', 'create')) return <NoAccess what="Creating broadcasts" />;
  const [templates, options] = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => Promise.all([broadcastTemplates(tx), audienceOptions(tx)]));
  return <BroadcastWizard templates={templates.map((t) => ({ id: t.id, name: t.name, channel: t.channel, category: t.category, approval: t.approval }))} options={options} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="New broadcast" description="Pick a template and an audience. You will see exactly who gets it before anything is sent." />
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
