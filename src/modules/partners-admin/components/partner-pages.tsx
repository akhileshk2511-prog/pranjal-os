// Server pages for /app/partners/channel and /app/partners/co-brokers, list and detail.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatCount, formatDate, formatINR, maskPhone } from '@/lib/format';
import { can } from '@/lib/rbac';
import { Section, StatusBadge } from '@/modules/bookings/components/bits';
import { daysLeft, OUTCOME_LABEL } from '@/modules/portal/partner/service';
import { partnerDetail, partnerList } from '../queries';
import { PARTNER_KIND_LABEL, PARTNER_STATUS_LABEL, type PartnerKind } from '../rules';
import { PartnerStatusActions } from './partner-status-actions';
import { PartnersView } from './partners-view';

const COPY: Record<PartnerKind, { title: string; description: string; path: string }> = {
  channel_partner: {
    title: 'Channel partners',
    description: 'Brokers who bring clients for our listings and projects. Registered clients are protected for the partner for 60 days.',
    path: '/app/partners/channel',
  },
  co_broker: {
    title: 'Co-brokers',
    description: 'Brokers we co-broke with: the listings shared with them, the clients they registered, and the split owed.',
    path: '/app/partners/co-brokers',
  },
};

function Loading() {
  return (
    <div className="flex flex-col gap-3 px-4 pt-6 md:px-6">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

async function ListBody({ kind }: { kind: PartnerKind }) {
  const s = await requireSession();
  if (!can(s, 'partners', 'view')) notFound();
  const { rows, summary } = await partnerList(s, kind);
  const c = COPY[kind];
  return (
    <>
      <PageHeader title={c.title} description={c.description} />
      <div className="grid gap-6 px-4 pb-8 md:px-6">
        <div className="grid gap-3 sm:grid-cols-4" data-testid="partner-tiles">
          <StatTile label="Partners" value={formatCount(summary.partners)} hint={`${formatCount(summary.active)} active`} />
          <StatTile label="Clients registered" value={formatCount(summary.registrations)} hint={`${formatCount(summary.protectedNow)} protected now`} />
          <StatTile label="Commission due" value={formatINR(summary.outstandingPaise)} hint="Due or invoiced" />
          <StatTile label="Commission paid" value={formatINR(summary.paidPaise)} hint="Paid or settled" />
        </div>
        <PartnersView kind={kind} rows={rows} basePath={c.path} canCreate={can(s, 'partners', 'create')} />
      </div>
    </>
  );
}

export function PartnersListPage({ kind }: { kind: PartnerKind }) {
  return (
    <Suspense fallback={<Loading />}>
      <ListBody kind={kind} />
    </Suspense>
  );
}

const th = 'py-2 pr-3 text-left font-medium text-fg-muted whitespace-nowrap';
const td = 'py-2 pr-3 align-top';

async function DetailBody({ kind, params }: { kind: PartnerKind; params: Promise<{ id: string }> }) {
  const s = await requireSession();
  if (!can(s, 'partners', 'view')) notFound();
  const { id } = await params;
  const d = await partnerDetail(s, id, kind);
  if (!d) notFound();
  const p = d.partner;
  const now = new Date();
  return (
    <>
      <PageHeader
        title={p.firmName}
        description={
          <>
            <Link href={COPY[kind].path} className="hover:underline">{COPY[kind].title}</Link> · {PARTNER_KIND_LABEL[kind]} · {PARTNER_STATUS_LABEL[p.status]}
          </>
        }
        actions={can(s, 'partners', 'approve') ? <PartnerStatusActions id={p.id} status={p.status} /> : <StatusBadge status={p.status} />}
      />
      <div className="grid gap-6 px-4 pb-8 md:px-6" data-testid="partner-detail">
        <div className="grid gap-3 sm:grid-cols-4">
          <StatTile label="Clients registered" value={formatCount(p.registrations)} hint={`${formatCount(p.protectedNow)} protected now`} />
          <StatTile label="Converted" value={formatCount(p.converted)} />
          <StatTile label="Commission due" value={formatINR(p.outstandingPaise)} />
          <StatTile label="Commission paid" value={formatINR(p.paidPaise)} />
        </div>
        <Section title="Contact and KYC">
          <dl className="grid gap-3 text-ui sm:grid-cols-3">
            <div><dt className="text-ui-sm text-fg-muted">Contact person</dt><dd>{p.contactName}</dd></div>
            <div><dt className="text-ui-sm text-fg-muted">Mobile</dt><dd>{p.phone ? maskPhone(p.phone) : 'Not given'}</dd></div>
            <div><dt className="text-ui-sm text-fg-muted">Email</dt><dd>{p.email ?? 'Not given'}</dd></div>
            <div><dt className="text-ui-sm text-fg-muted">MahaRERA agent number</dt><dd>{p.reraNumber ?? 'Not given'}</dd></div>
            <div><dt className="text-ui-sm text-fg-muted">PAN</dt><dd>{p.panMasked ?? 'Not given'}</dd></div>
            <div><dt className="text-ui-sm text-fg-muted">GSTIN</dt><dd>{p.gstin ?? 'Not given'}</dd></div>
            <div><dt className="text-ui-sm text-fg-muted">Relationship manager</dt><dd>{p.managerName ?? 'Not assigned'}</dd></div>
            <div><dt className="text-ui-sm text-fg-muted">Onboarded</dt><dd>{p.onboardedAt ? formatDate(p.onboardedAt) : 'Not yet'}</dd></div>
            <div><dt className="text-ui-sm text-fg-muted">Partner portal</dt><dd>{p.portalEnabled ? 'On' : 'Off'}</dd></div>
          </dl>
        </Section>
        <Section title="Registered clients" testId="partner-registrations">
          {d.registrations.length === 0 ? (
            <p className="text-ui text-fg-muted">No clients registered yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-ui-sm">
                <thead><tr><th className={th}>Client</th><th className={th}>For</th><th className={th}>Outcome</th><th className={th}>Protection</th><th className={th}>Registered</th></tr></thead>
                <tbody>
                  {d.registrations.map((r) => {
                    const left = daysLeft(r.protectionUntil, now);
                    return (
                      <tr key={r.id} className="border-t border-border">
                        <td className={td}>
                          {r.clientName}
                          {r.leadCode ? <div className="text-caption text-fg-muted"><Link className="hover:underline" href={`/app/leads/${r.leadCode}`}>{r.leadCode}</Link></div> : null}
                        </td>
                        <td className={td}>{r.projectName ?? r.listingCode ?? 'Any listing'}</td>
                        <td className={td}><StatusBadge status={r.outcome} /><span className="sr-only">{OUTCOME_LABEL[r.outcome]}</span></td>
                        <td className={`${td} tnum`}>{left == null ? 'None' : left > 0 ? `${left} days left` : 'Ended'}</td>
                        <td className={td}>{formatDate(r.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Section>
        <div className="grid gap-6 lg:grid-cols-2">
          <Section title="Commissions">
            {d.commissions.length === 0 ? (
              <p className="text-ui text-fg-muted">No commissions yet.</p>
            ) : (
              <table className="w-full text-ui-sm">
                <thead><tr><th className={th}>Booking</th><th className={th}>Status</th><th className={th}>Due</th><th className={`${th} text-right`}>Amount</th></tr></thead>
                <tbody>
                  {d.commissions.map((c) => (
                    <tr key={c.id} className="border-t border-border">
                      <td className={td}>{c.bookingRef ?? 'Not linked'}</td>
                      <td className={td}><StatusBadge status={c.status} /></td>
                      <td className={td}>{c.dueDate ? formatDate(c.dueDate) : 'Not set'}</td>
                      <td className={`${td} tnum text-right`}>{formatINR(c.amountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>
          <Section title="Payouts">
            {d.payouts.length === 0 ? (
              <p className="text-ui text-fg-muted">No payouts yet.</p>
            ) : (
              <table className="w-full text-ui-sm">
                <thead><tr><th className={th}>Status</th><th className={th}>Paid on</th><th className={th}>Reference</th><th className={`${th} text-right`}>Amount</th><th className={`${th} text-right`}>TDS</th></tr></thead>
                <tbody>
                  {d.payouts.map((x) => (
                    <tr key={x.id} className="border-t border-border">
                      <td className={td}><StatusBadge status={x.status} /></td>
                      <td className={td}>{x.paidAt ? formatDate(x.paidAt) : 'Not yet'}</td>
                      <td className={td}>{x.reference ?? 'None'}</td>
                      <td className={`${td} tnum text-right`}>{formatINR(x.amountPaise)}</td>
                      <td className={`${td} tnum text-right`}>{formatINR(x.tdsPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>
        </div>
        <Section title="Listings shared with this partner">
          {d.listings.length === 0 ? (
            <p className="text-ui text-fg-muted">No listings shared. Share a listing for co-broking from its listing page.</p>
          ) : (
            <ul className="grid gap-2 text-ui sm:grid-cols-2">
              {d.listings.map((l) => (
                <li key={l.code} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
                  <span className="min-w-0 truncate"><Link className="hover:underline" href={`/app/listings/${encodeURIComponent(l.code)}`}>{l.code}</Link> {l.title}</span>
                  <span className="shrink-0 text-caption text-fg-muted">{l.visibility === 'network' ? 'All partners' : 'This partner'}{l.splitPercent != null ? ` · ${l.splitPercent}% split` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

export function PartnerDetailPage({ kind, params }: { kind: PartnerKind; params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <DetailBody kind={kind} params={params} />
    </Suspense>
  );
}
