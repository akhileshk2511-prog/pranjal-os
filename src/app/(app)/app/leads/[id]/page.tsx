import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { LeadPageClient } from '@/modules/leads/detail/components/lead-page-client';
import { LeadRecordSkeleton } from '@/modules/leads/detail/components/lead-panel';
import { getLeadRecord } from '@/modules/leads/detail/queries';
import { LeadTasks } from '@/modules/tasks/components/my-day-widget';

export const metadata: Metadata = { title: 'Lead' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, requireSession()]);
  if (!can(session, 'leads', 'view')) return <NoAccess what="Leads" />;
  const lead = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getLeadRecord(tx, session, decodeURIComponent(id)));
  if (!lead) notFound();
  const tasks = can(session, 'tasks', 'view') ? (
    <Suspense fallback={<div className="h-16 animate-pulse rounded bg-neutral-100" />}>
      <LeadTasks leadId={lead.id} contactId={lead.contact.id} contactName={lead.contact.fullName} />
    </Suspense>
  ) : undefined;
  return <LeadPageClient initial={lead} tasksSlot={tasks} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="h-[calc(100dvh-3.5rem)]">
      <Suspense fallback={<LeadRecordSkeleton />}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}
