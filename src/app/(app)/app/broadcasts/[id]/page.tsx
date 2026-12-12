import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { BroadcastDetail } from '@/modules/broadcasts/components/broadcast-detail';
import { getBroadcast } from '@/modules/broadcasts/queries';
import { broadcastRecipientsPage, broadcastStats } from '@/modules/broadcasts/service';

export const metadata: Metadata = { title: 'Broadcast' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, requireSession()]);
  if (!can(session, 'broadcasts', 'view')) return <NoAccess what="Broadcasts" />;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const b = await getBroadcast(tx, id);
    if (!b) return null;
    return { b, stats: await broadcastStats(tx, id), recipients: await broadcastRecipientsPage(tx, id) };
  });
  if (!data) notFound();
  return (
    <>
      <PageHeader title={data.b.b.name} description={`${data.b.b.channel === 'whatsapp' ? 'WhatsApp' : data.b.b.channel === 'sms' ? 'SMS' : 'Email'} template ${data.b.templateName ?? ''}`} />
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-6">
        <BroadcastDetail
          id={id}
          status={data.b.b.status}
          stats={data.stats}
          recipients={data.recipients}
          canEdit={can(session, 'broadcasts', 'edit')}
          scheduledAt={data.b.b.scheduledAt?.toISOString() ?? null}
        />
      </div>
    </>
  );
}

export default function Page({ params }: PageProps<'/app/broadcasts/[id]'>) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body params={params} />
    </Suspense>
  );
}
