import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronRight, Phone } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatINR, formatTime } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { BOOKING_LABEL, isUpcomingVisit, VISIT_LABEL } from '@/modules/portal/buyer/service';
import { myBookings, myVisits, shortlist } from '@/modules/portal/buyer/queries';
import { PortalSkeleton, StatTile } from '@/modules/portal/shell/portal-shell';
import { RenewalAnswer } from '@/modules/portal/tenant/components/renewal-answer';
import { Empty, SectionTitle, TenantFrame } from '@/modules/portal/tenant/frame';
import { tenantLeases, type TenantLease } from '@/modules/portal/tenant/queries';
import { canAnswerRenewal, daysTo } from '@/modules/portal/tenant/service';

export const metadata = { title: 'My home' };

const RENEWAL_TEXT: Record<string, string> = {
  due_90: 'Your licence ends in about 3 months.',
  due_60: 'Your licence ends in about 2 months.',
  due_30: 'Your licence ends within a month.',
  in_negotiation: 'You asked to renew. Your agent is preparing the terms.',
};

function LeaseCard({ l, today }: { l: TenantLease; today: string }) {
  const left = daysTo(l.endDate, today);
  return (
    <section className="rounded-md border border-border bg-surface p-4" data-testid="tenant-lease" data-code={l.code}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-medium">{l.title}</div>
          <div className="text-caption text-fg-muted">
            {l.code}
            {l.address ? `, ${l.address}` : ''}
          </div>
        </div>
        <Badge variant={l.status === 'active' ? 'success' : l.status === 'notice_period' ? 'warning' : 'neutral'}>
          {l.status === 'active' ? 'Active' : l.status === 'notice_period' ? 'Notice period' : l.status === 'renewed' ? 'Renewed' : l.status === 'expired' ? 'Ended' : 'Closed'}
        </Badge>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-ui">
        <div>
          <dt className="text-caption text-fg-muted">Rent</dt>
          <dd className="font-medium tabular-nums">{formatINR(l.rentPaise)} a month</dd>
        </div>
        <div>
          <dt className="text-caption text-fg-muted">Licence</dt>
          <dd className="tabular-nums">
            {formatDate(l.startDate)} to {formatDate(l.endDate)}
          </dd>
        </div>
        <div>
          <dt className="text-caption text-fg-muted">Deposit held</dt>
          <dd className="tabular-nums" data-testid="tenant-deposit">
            {formatINR(l.deposit.refundablePaise)}
            {l.deposit.pendingPaise > 0 ? <span className="text-caption text-warning-text"> ({formatINR(l.deposit.pendingPaise)} to pay)</span> : null}
          </dd>
        </div>
        <div>
          <dt className="text-caption text-fg-muted">Next rent</dt>
          <dd className="tabular-nums" data-testid="tenant-next-rent">
            {l.rent.next ? `${formatINR(l.rent.next.amountPaise - l.rent.next.paidPaise)} on ${formatDate(l.rent.next.dueDate)}` : 'Nothing due'}
          </dd>
        </div>
      </dl>
      {l.rent.overduePaise > 0 ? (
        <p className="mt-3 rounded-sm bg-danger/10 px-3 py-2 text-ui text-danger-text" data-testid="tenant-overdue">
          {formatINR(l.rent.overduePaise)} rent is past due. Please pay or call your agent.
        </p>
      ) : null}
      {l.lockInEnds && l.lockInEnds > today ? <p className="mt-2 text-caption text-fg-muted">Lock-in until {formatDate(l.lockInEnds)}.</p> : null}
      {l.renewal ? (
        <div className="mt-4 rounded-md bg-brand-50 p-3" data-testid="tenant-renewal" data-status={l.renewalStatus}>
          <div className="font-medium text-brand-700">{RENEWAL_TEXT[l.renewalStatus] ?? 'Renewal'}</div>
          <p className="mt-1 text-ui">
            Suggested terms: {formatINR(l.renewal.rentPaiseMonthly)} a month ({l.renewal.increasePercent}% more) from {formatDate(l.renewal.startDate)} for{' '}
            {l.renewal.months} months. Deposit stays {formatINR(l.renewal.depositPaise)}.
          </p>
          {left > 0 && l.noticeBy ? <p className="mt-1 text-caption text-fg-muted">Please tell us by {formatDate(l.noticeBy)} ({l.noticeDays} days notice).</p> : null}
          <div className="mt-3">
            <RenewalAnswer leaseId={l.id} canRenew={canAnswerRenewal(l.status, l.renewalStatus, 'renew')} />
          </div>
        </div>
      ) : l.renewalStatus === 'not_renewing' && (l.status === 'active' || l.status === 'notice_period') ? (
        <p className="mt-3 text-ui text-fg-muted" data-testid="tenant-renewal" data-status="not_renewing">
          You told us you plan to move out. Your agent will plan the move-out inspection with you.
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3 text-ui">
        {l.agreementUrl ? (
          <a href={l.agreementUrl} className="text-primary underline-offset-4 hover:underline" target="_blank" rel="noreferrer">
            Agreement copy
          </a>
        ) : null}
        <Link href="/portal/tenant/payments" className="text-primary underline-offset-4 hover:underline">
          Rent and deposit
        </Link>
        {l.agent ? (
          <span className="ml-auto inline-flex items-center gap-1 text-fg-muted">
            {l.agent.name}
            {l.agent.phone ? (
              <a href={`tel:${l.agent.phone}`} className="inline-flex items-center text-primary" aria-label={`Call ${l.agent.name}`}>
                <Phone className="size-4" aria-hidden />
              </a>
            ) : null}
          </span>
        ) : null}
      </div>
    </section>
  );
}

async function Body() {
  const s = await requirePortalSession(['tenant', 'buyer']);
  const today = new Date().toISOString().slice(0, 10);
  const [leases, bookings, visits, list] = await Promise.all([tenantLeases(s, today), myBookings(s, today), myVisits(s, 20), shortlist(s, 60)]);
  const upcoming = visits.filter((v) => isUpcomingVisit(v.status, v.start)).sort((a, b) => a.start.localeCompare(b.start));
  const due = bookings.reduce((t, b) => t + b.duePaise, 0);
  return (
    <TenantFrame session={s} active="/portal/tenant">
      <h1 className="font-display text-h2 font-bold">Hi {s.firstName}</h1>
      <p className="mb-4 text-ui text-fg-muted">Everything about your home search and your home with {s.orgName}.</p>
      <div className="mb-2 grid grid-cols-3 gap-2">
        <StatTile label="Shortlisted" value={String(list.length)} testId="tenant-stat-shortlist" />
        <StatTile label="Visits coming up" value={String(upcoming.length)} testId="tenant-stat-visits" />
        <StatTile label="Amount due" value={due > 0 ? formatINR(due) : leases[0]?.rent.overduePaise ? formatINR(leases[0].rent.overduePaise) : 'Nil'} testId="tenant-stat-due" />
      </div>

      {leases.length ? (
        <>
          <SectionTitle>Your home</SectionTitle>
          <div className="space-y-3">
            {leases.map((l) => (
              <LeaseCard key={l.id} l={l} today={today} />
            ))}
          </div>
        </>
      ) : null}

      {bookings.length ? (
        <>
          <SectionTitle>Your bookings</SectionTitle>
          <ul className="space-y-2" data-testid="buyer-bookings">
            {bookings.map((b) => (
              <li key={b.id}>
                <Link href="/portal/tenant/payments" className="block rounded-md border border-border bg-surface p-4 hover:bg-neutral-50" data-testid="buyer-booking" data-code={b.code}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {b.project}, {b.unit}
                      </div>
                      <div className="text-caption text-fg-muted">
                        {b.code}, agreement value {formatINR(b.agreementValuePaise)}
                      </div>
                    </div>
                    <Badge variant={b.status === 'confirmed' ? 'success' : 'neutral'}>{BOOKING_LABEL[b.status] ?? b.status}</Badge>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-ui">
                    <span className="tabular-nums">{b.duePaise > 0 ? `${formatINR(b.duePaise)} due now` : 'Nothing due now'}</span>
                    <ChevronRight className="size-4 text-fg-muted" aria-hidden />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <SectionTitle>Visits</SectionTitle>
      {upcoming.length ? (
        <ul className="space-y-2" data-testid="tenant-visits">
          {upcoming.map((v) => (
            <li key={v.id} className="rounded-md border border-border bg-surface p-4" data-testid="tenant-visit">
              <div className="flex items-start justify-between gap-3">
                <div className="font-medium tabular-nums">
                  {formatDate(v.start)}, {formatTime(v.start)}
                </div>
                <Badge variant="brand">{VISIT_LABEL[v.status] ?? v.status}</Badge>
              </div>
              {v.listings.length ? <div className="mt-1 text-ui">{v.listings.join(', ')}</div> : null}
              <div className="mt-1 text-caption text-fg-muted">
                {[v.place, v.agent ? `with ${v.agent}` : null].filter(Boolean).join(', ')}
              </div>
              {v.rescheduleToken ? (
                <Link href={`/v/${v.rescheduleToken}`} className="mt-2 inline-block text-ui text-primary underline-offset-4 hover:underline">
                  Change or cancel
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <Empty testId="tenant-visits-empty">No visits booked. Ask your agent, or pick a home from your shortlist.</Empty>
      )}

      <SectionTitle
        action={
          list.length ? (
            <Link href="/portal/tenant/shortlist" className="text-ui text-primary">
              See all
            </Link>
          ) : null
        }
      >
        Shortlist
      </SectionTitle>
      {list.length ? (
        <ul className="grid grid-cols-2 gap-2">
          {list.slice(0, 4).map((x) => (
            <li key={x.listingId} className="rounded-md border border-border bg-surface p-3 text-ui">
              <div className="line-clamp-2 font-medium">{x.title}</div>
              <div className="mt-1 tabular-nums text-fg-muted">{x.rentPaise ? `${formatINR(x.rentPaise)} a month` : x.pricePaise ? formatINR(x.pricePaise) : 'Price on request'}</div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Homes your agent shares with you will show up here.</Empty>
      )}
    </TenantFrame>
  );
}

export default function TenantHomePage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body />
    </Suspense>
  );
}
