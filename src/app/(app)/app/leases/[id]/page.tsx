import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { formatDate, formatINR, formatRelative } from '@/lib/format';
import { can, scopeFor } from '@/lib/rbac';
import { DepositLedger } from '@/modules/deposits/components/deposit-ledger';
import { LeaseStatusBadge, RenewalBadge } from '@/modules/leases/components/badges';
import { ComplianceForm } from '@/modules/leases/components/compliance-form';
import { EscalationCalculator } from '@/modules/leases/components/escalation-calculator';
import { LeaseActions } from '@/modules/leases/components/lease-actions';
import { RenewalPanel } from '@/modules/leases/components/renewal-panel';
import { RentSchedule } from '@/modules/leases/components/rent-schedule';
import { getLease, leaseActivities } from '@/modules/leases/queries';
import { termMonths } from '@/modules/leases/service';
import { AGREEMENT_LABEL, ROLE_LABEL } from '@/modules/leases/types';
import { istToday } from '@/modules/visits/queries';

export const metadata: Metadata = { title: 'Lease' };

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section className="rounded-md border border-border bg-surface p-4" id={id}>
      <h2 className="mb-3 font-display text-h4 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <>
      <dt className="text-fg-muted">{k}</dt>
      <dd className="tnum">{v}</dd>
    </>
  );
}

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!can(session, 'leases', 'view') || id.length > 64) notFound();
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const lease = await getLease(tx, session, id);
    return lease ? { lease, activity: await leaseActivities(tx, lease.id) } : null;
  });
  if (!data) notFound();
  const { lease: l, activity } = data;
  const editScope = scopeFor(session, 'leases', 'edit');
  const canEdit = editScope != null && (editScope !== 'own' || l.agentUserId === session.userId);
  const today = istToday();
  const months = termMonths(l.startDate, l.endDate);
  const running = l.status === 'active' || l.status === 'notice_period' || l.status === 'expired';
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-h2 font-bold" data-testid="lease-code">{l.code}</h1>
            <LeaseStatusBadge status={l.status} />
            <RenewalBadge status={l.renewalStatus} />
          </div>
          <p className="mt-1 text-ui text-fg-muted">
            {l.place}
            {l.microMarket ? `, ${l.microMarket}` : ''}
            {l.listingCode && l.listingId ? <> · <Link href={`/app/listings/${l.listingId}`} className="hover:underline">{l.listingCode}</Link></> : null}
          </p>
          {l.renewedFrom && <p className="text-ui-sm text-fg-muted">Renewal of <Link href={`/app/leases/${l.renewedFrom.id}`} className="underline">{l.renewedFrom.code}</Link></p>}
        </div>
        <LeaseActions id={l.id} status={l.status} renewalStatus={l.renewalStatus} canEdit={canEdit} />
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
        <div className="flex flex-col gap-4">
          <Section title="Terms">
            <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-1.5 text-ui" data-testid="lease-terms">
              <Row k="Agreement" v={AGREEMENT_LABEL[l.agreementType]} />
              <Row k="Term" v={`${formatDate(l.startDate)} to ${formatDate(l.endDate)} (${months} months)`} />
              <Row k="Ends" v={l.daysLeft >= 0 ? `In ${l.daysLeft} days` : `${-l.daysLeft} days ago`} />
              <Row k="Rent" v={`${formatINR(l.rentPaiseMonthly)} a month, due on day ${l.rentDueDay}`} />
              <Row k="Escalation" v={l.escalationPercent ? `${l.escalationPercent}% every ${l.escalationEveryMonths} months` : 'None'} />
              <Row k="Deposit" v={formatINR(l.depositPaise)} />
              <Row k="Lock-in" v={l.lockInMonths ? `${l.lockInMonths} months, until ${formatDate(l.lockInEndsOn!)}` : 'None'} />
              <Row k="Notice" v={`${l.noticePeriodDays} days, give notice by ${formatDate(l.noticeBy)} to leave at the end`} />
              <Row k="Maintenance" v={l.maintenanceBy === 'tenant' ? 'Paid by the tenant' : 'Paid by the landlord'} />
              {l.brokeragePaise ? <Row k="Brokerage" v={formatINR(l.brokeragePaise)} /> : null}
              {l.agentName ? <Row k="Agent" v={l.agentName} /> : null}
              {l.notes ? <Row k="Notes" v={l.notes} /> : null}
            </dl>
          </Section>

          <Section title="Parties">
            <ul className="flex flex-col gap-1.5 text-ui" data-testid="lease-parties">
              {l.parties.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <Link href={`/app/contacts/${p.contactId}`} className="font-medium hover:underline">{p.name}</Link>
                    <span className="ml-2 text-fg-muted">{ROLE_LABEL[p.role]}{p.isPrimary ? ', primary' : ''}</span>
                  </span>
                  <span className="tnum text-fg-muted">{p.phoneMasked}</span>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Security deposit" id="deposit">
            <DepositLedger
              leaseId={l.id}
              leaseStatus={l.status}
              today={today}
              summary={l.deposit}
              groups={l.ledger}
              canRecord={can(session, 'deposits', 'create')}
              canShare={can(session, 'deposits', 'view')}
            />
          </Section>

          <Section title="Rent schedule">
            <RentSchedule rows={l.schedule} canEdit={canEdit} />
          </Section>
        </div>

        <div className="flex flex-col gap-4">
          <Section title="Registration and police">
            <ComplianceForm
              id={l.id}
              registrationStatus={l.registrationStatus}
              registrationNumber={l.registrationNumber}
              policeVerification={l.policeVerification}
              policeVerificationRef={l.policeVerificationRef}
              canEdit={canEdit}
            />
          </Section>

          {running && (
            <Section title="Renewal">
              <RenewalPanel
                id={l.id}
                terms={{ startDate: l.startDate, endDate: l.endDate, rentPaiseMonthly: l.rentPaiseMonthly, depositPaise: l.depositPaise, escalationPercent: l.escalationPercent, escalationEveryMonths: l.escalationEveryMonths, months }}
                renewedTo={l.renewedTo}
                canCreate={can(session, 'leases', 'create') && canEdit}
              />
            </Section>
          )}

          <Section title="Escalation calculator">
            <EscalationCalculator rentPaise={l.rentPaiseMonthly} pct={l.escalationPercent} every={l.escalationEveryMonths} months={months} />
          </Section>

          <Section title="Activity">
            {activity.length ? (
              <ol className="flex flex-col gap-2 text-ui" data-testid="lease-activity">
                {activity.map((a) => (
                  <li key={a.id}>
                    <div className="font-medium">{a.title}</div>
                    {a.body ? <div className="whitespace-pre-line text-ui-sm text-fg-muted">{a.body}</div> : null}
                    <div className="text-caption text-fg-muted">{formatRelative(a.occurredAt)}{a.actorName ? ` · ${a.actorName}` : ''}</div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-ui text-fg-muted">Nothing yet.</p>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6">
      <Link href="/app/leases" className="mb-4 inline-block text-ui text-fg-muted hover:text-fg">All leases</Link>
      <Suspense fallback={<div className="flex flex-col gap-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-48 w-full" /><Skeleton className="h-48 w-full" /></div>}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}
