import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatINR } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { PartnerFrame } from '@/modules/portal/partner/frame';
import { partnerHome, partnerProfile } from '@/modules/portal/partner/queries';
import { PROTECTION_DAYS } from '@/modules/portal/partner/service';
import { PortalSkeleton, StatTile } from '@/modules/portal/shell/portal-shell';

export const metadata = { title: 'Partner home' };

async function Body() {
  const s = await requirePortalSession('partner');
  const [home, profile] = await Promise.all([partnerHome(s), partnerProfile(s)]);
  return (
    <PartnerFrame session={s} active="/portal/partner">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-h2 font-bold">Hi {s.firstName}</h1>
          <p className="text-ui text-fg-muted">{profile?.firmName ?? 'Partner'}{profile?.reraNumber ? `, RERA ${profile.reraNumber}` : ''}</p>
        </div>
        {profile && profile.status !== 'active' ? <Badge variant="warning">{profile.status === 'suspended' ? 'Paused' : 'Setup pending'}</Badge> : null}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label="Protected clients" value={String(home.protectedClients)} testId="partner-stat-protected" />
        <StatTile label="Registered this month" value={String(home.thisMonth)} testId="partner-stat-month" />
        <StatTile label="Commission due" value={formatINR(home.totals.duePaise)} testId="partner-stat-due" />
        <StatTile label="Paid to you" value={formatINR(home.totals.paidPaise)} hint={home.totals.tdsPaise ? `after ${formatINR(home.totals.tdsPaise)} TDS` : undefined} testId="partner-stat-paid" />
      </div>
      <ul className="mt-5 space-y-2">
        {[
          { href: '/portal/partner/clients', title: 'Register a client', body: `Each client you register is yours for ${PROTECTION_DAYS} days.` },
          { href: '/portal/partner/listings', title: `${home.listings} listings open for co-broking`, body: 'Share them with your buyers and tenants.' },
          { href: '/portal/partner/passbook', title: 'Passbook', body: 'Commission earned, due and paid, with TDS.' },
        ].map((x) => (
          <li key={x.href}>
            <Link href={x.href} className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface p-4 hover:bg-neutral-50">
              <span>
                <span className="block font-medium">{x.title}</span>
                <span className="block text-caption text-fg-muted">{x.body}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {profile?.managerName ? (
        <p className="mt-5 text-ui text-fg-muted">
          Your relationship manager is {profile.managerName}
          {profile.managerPhone ? (
            <>
              {' '}
              (<a href={`tel:${profile.managerPhone}`} className="text-primary">call</a>)
            </>
          ) : null}
          .
        </p>
      ) : null}
    </PartnerFrame>
  );
}

export default function PartnerHomePage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body />
    </Suspense>
  );
}
