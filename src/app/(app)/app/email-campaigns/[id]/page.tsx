import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { DEFAULT_AUDIENCE } from '@/modules/broadcasts/schema';
import { BroadcastDetail } from '@/modules/broadcasts/components/broadcast-detail';
import { audienceOptions } from '@/modules/broadcasts/queries';
import { broadcastRecipientsPage } from '@/modules/broadcasts/service';
import { EmailEditor } from '@/modules/email-campaigns/components/email-editor';
import { getEmailCampaign, pickableListings } from '@/modules/email-campaigns/queries';
import type { EmailDesign } from '@/modules/email-campaigns/schema';
import { emailStats } from '@/modules/email-campaigns/service';

export const metadata: Metadata = { title: 'Email campaign' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, requireSession()]);
  if (!can(session, 'broadcasts', 'view')) return <NoAccess what="Email campaigns" />;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const c = await getEmailCampaign(tx, id);
    if (!c) return null;
    const design = (c.design ?? {}) as EmailDesign;
    if (c.status === 'draft') return { c, design, draft: { listings: await pickableListings(tx), options: await audienceOptions(tx) } };
    return { c, design, sent: { stats: await emailStats(tx, c.id, design.broadcastId), recipients: design.broadcastId ? await broadcastRecipientsPage(tx, design.broadcastId) : [] } };
  });
  if (!data) notFound();
  const { c, design } = data;
  if (data.draft) {
    return (
      <>
        <PageHeader title={c.name} description="Draft" />
        <div className="mx-auto w-full max-w-7xl px-4 pb-16 md:px-6">
          <EmailEditor
            initial={{
              id: c.id, name: c.name, subject: c.subject, fromName: c.fromName, preheader: design.preheader ?? '', intro: design.intro ?? '', listingIds: design.listingIds ?? [],
              outro: design.outro ?? '', ctaLabel: design.ctaLabel ?? '', ctaUrl: design.ctaUrl ?? '', audience: design.audience ?? DEFAULT_AUDIENCE,
            }}
            listings={data.draft.listings}
            options={data.draft.options}
          />
        </div>
      </>
    );
  }
  const s = data.sent!.stats;
  return (
    <>
      <PageHeader title={c.name} description={`${c.subject}. Audience: ${design.audienceLabel ?? ''}`} />
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-6">
        <BroadcastDetail
          id={design.broadcastId ?? c.id}
          status={c.status}
          stats={{ ...s, read: s.opened }}
          recipients={data.sent!.recipients}
          canEdit={false}
          scheduledAt={c.scheduledAt?.toISOString() ?? null}
        />
        <p className="mt-4 text-ui-sm text-fg-muted">
          Opened counts people whose mail app loaded images; Apple Mail privacy makes this an estimate. Clicked: {s.clicked.toLocaleString('en-IN')}. Unsubscribed: {s.unsubscribed.toLocaleString('en-IN')}.
        </p>
      </div>
    </>
  );
}

export default function Page({ params }: PageProps<'/app/email-campaigns/[id]'>) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body params={params} />
    </Suspense>
  );
}
