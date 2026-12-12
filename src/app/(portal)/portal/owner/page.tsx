import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatCount } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { LISTING_STATUS_LABEL, listingPrice } from '@/modules/portal/owner/format';
import { OWNER_NAV } from '@/modules/portal/owner/nav';
import { getOwnerHome } from '@/modules/portal/owner/queries';
import { PortalShell, PortalSkeleton, StatTile } from '@/modules/portal/shell/portal-shell';

export const metadata = { title: 'My listings' };

async function Body() {
  const s = await requirePortalSession('owner');
  const home = await getOwnerHome(s);
  return (
    <PortalShell session={s} nav={OWNER_NAV} active="/portal/owner">
      <h1 className="font-display text-h2 font-bold">Hi {s.firstName}</h1>
      <p className="mb-4 text-ui text-fg-muted">How your properties are doing with {s.orgName}.</p>
      <div className="mb-5 grid grid-cols-3 gap-2">
        <StatTile label="Enquiries, 7 days" value={formatCount(home.totals.enquiries7d)} testId="owner-stat-enquiries" />
        <StatTile label="Visits coming up" value={formatCount(home.totals.upcomingVisits)} testId="owner-stat-visits" />
        <StatTile label="Open offers" value={formatCount(home.totals.openOffers)} testId="owner-stat-offers" />
      </div>
      {home.leases ? (
        <Link href="/portal/owner/lease" className="mb-5 flex items-center justify-between rounded-md border border-border bg-surface px-4 py-3 text-ui hover:bg-neutral-50" data-testid="owner-lease-link">
          <span>
            {home.leases === 1 ? 'Your lease, rent and deposit' : `${home.leases} leases, rent and deposits`}
          </span>
          <ChevronRight className="size-4 text-fg-muted" aria-hidden />
        </Link>
      ) : null}
      <h2 className="mb-2 font-display text-h4 font-bold">Your listings</h2>
      {home.listings.length ? (
        <ul className="space-y-2" data-testid="owner-listings">
          {home.listings.map((l) => (
            <li key={l.id}>
              <Link href={`/portal/owner/listings/${l.code}`} className="block rounded-md border border-border bg-surface p-4 hover:bg-neutral-50" data-testid="owner-listing" data-code={l.code}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{l.title}</div>
                    <div className="text-caption text-fg-muted">
                      {l.code}
                      {l.place ? ` · ${l.place}` : ''}
                    </div>
                  </div>
                  <Badge variant={l.status === 'available' ? 'success' : 'neutral'}>{LISTING_STATUS_LABEL[l.status] ?? l.status}</Badge>
                </div>
                <div className="mt-1 text-ui font-medium tabular-nums">{listingPrice(l)}</div>
                <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
                  {[
                    ['Views', l.views],
                    ['Enquiries', l.enquiries],
                    ['Visits', l.visits],
                    ['Shares', l.shares],
                  ].map(([k, v]) => (
                    <div key={k as string} className="rounded-sm bg-neutral-50 py-1.5">
                      <dt className="text-caption text-fg-muted">{k}</dt>
                      <dd className="font-medium tabular-nums">{formatCount(v as number)}</dd>
                    </div>
                  ))}
                </dl>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-ui text-fg-muted">No listings yet. Your agent will add them here once your property is listed.</p>
      )}
      <p className="mt-6 text-caption text-fg-muted">To protect privacy, people who enquire are shown by first name only. Your agent handles every call.</p>
    </PortalShell>
  );
}

export default function OwnerHomePage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body />
    </Suspense>
  );
}
