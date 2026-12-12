import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { sql } from 'drizzle-orm';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { ReferralsView } from '@/modules/referrals/components/referrals-view';
import { listReferrals } from '@/modules/referrals/queries';

export const metadata: Metadata = { title: 'Referrals' };

async function Body() {
  const s = await requireSession();
  if (!can(s, 'campaigns', 'view')) notFound();
  const [rows, clients] = await Promise.all([
    listReferrals(s),
    // Happy clients to hand codes to: people with a won deal or a confirmed booking.
    withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) =>
      (await tx.execute(sql`
        select distinct on (c.id) c.id as "contactId", c.full_name || ' (' || l.code || ')' as label from leads l join contacts c on c.id = l.contact_id
        where l.deleted_at is null and (l.won_at is not null or exists (select 1 from bookings b where b.lead_id = l.id and b.status = 'confirmed'))
        order by c.id limit 200`)) as unknown as { contactId: string; label: string }[]),
  ]);
  const linked = rows.filter((r) => r.referredLeadCode).length;
  const eligible = rows.filter((r) => r.reward === 'eligible').length;
  return (
    <>
      <PageHeader title="Referrals" description="Clients share their link; enquiries through it are tagged as referrals. Rewards become due when the referred lead closes." />
      <div className="grid gap-6 px-4 pb-8 md:px-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <StatTile label="Codes given" value={new Set(rows.map((r) => r.code.split(':')[0])).size.toLocaleString('en-IN')} />
          <StatTile label="Leads referred" value={linked.toLocaleString('en-IN')} />
          <StatTile label="Rewards due" value={eligible.toLocaleString('en-IN')} />
        </div>
        <ReferralsView rows={rows} siteUrl={process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'} clientLeads={clients.sort((a, b) => a.label.localeCompare(b.label))}
          canCreate={can(s, 'campaigns', 'create')} canLink={can(s, 'leads', 'edit')} canReward={can(s, 'campaigns', 'approve')} />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 w-full" /></div>}>
      <Body />
    </Suspense>
  );
}
