import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { formatDate, formatINR } from '@/lib/format';
import { can } from '@/lib/rbac';
import { ACCOUNT_LABEL, EVENT_LABEL } from '@/modules/deposits/service';
import { getLease } from '@/modules/leases/queries';
import { ROLE_LABEL } from '@/modules/leases/types';

export const metadata: Metadata = { title: 'Deposit receipt' };

async function Body({ params }: { params: Promise<{ id: string; group: string }> }) {
  const { id, group } = await params;
  const session = await requireSession();
  if (!can(session, 'deposits', 'view') || id.length > 64 || !/^[0-9a-f-]{36}$/i.test(group)) notFound();
  const l = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getLease(tx, session, id));
  const g = l?.ledger.find((x) => x.entryGroupId === group);
  if (!l || !g) notFound();
  const parties = l.parties.filter((p) => p.isPrimary && (p.role === 'licensee' || p.role === 'licensor'));
  return (
    <article className="rounded-md border border-border bg-surface p-6 print:border-0 print:p-0" data-testid="deposit-receipt">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <div className="font-display text-h3 font-bold">{session.orgName}</div>
          <div className="text-ui text-fg-muted">Security deposit receipt</div>
        </div>
        <div className="text-right">
          <div className="tnum font-display text-h4 font-semibold">{g.receiptNo}</div>
          <div className="tnum text-ui text-fg-muted">{formatDate(g.occurredAt)}</div>
        </div>
      </header>
      <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-2 text-ui">
        <dt className="text-fg-muted">Lease</dt>
        <dd>{l.code}, {l.place}</dd>
        {parties.map((p) => (
          <div key={p.id} className="contents">
            <dt className="text-fg-muted">{ROLE_LABEL[p.role]}</dt>
            <dd>{p.name}</dd>
          </div>
        ))}
        <dt className="text-fg-muted">Entry</dt>
        <dd>{EVENT_LABEL[g.event]}</dd>
        <dt className="text-fg-muted">Amount</dt>
        <dd className="tnum font-display text-h4 font-semibold">{formatINR(g.amountPaise)}</dd>
        {g.reference ? (
          <>
            <dt className="text-fg-muted">Reference</dt>
            <dd>{g.reference}</dd>
          </>
        ) : null}
        {g.note ? (
          <>
            <dt className="text-fg-muted">Note</dt>
            <dd>{g.note}</dd>
          </>
        ) : null}
        <dt className="text-fg-muted">Posted</dt>
        <dd>{g.lines.map((x) => `${x.side === 'debit' ? 'Dr' : 'Cr'} ${ACCOUNT_LABEL[x.account]}`).join(', ')}</dd>
        <dt className="text-fg-muted">Agreed deposit</dt>
        <dd className="tnum">{formatINR(l.deposit.agreedPaise)}</dd>
        <dt className="text-fg-muted">Still held</dt>
        <dd className="tnum">{formatINR(l.deposit.refundablePaise)}</dd>
      </dl>
      <p className="mt-8 text-caption text-fg-muted">Computer generated receipt. Recorded by {g.byName ?? 'our team'}.</p>
    </article>
  );
}

export default function Page({ params }: { params: Promise<{ id: string; group: string }> }) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 md:px-6">
      <div className="mb-4 flex justify-between print:hidden">
        <ReceiptBack params={params} />
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}

async function ReceiptBackInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Link href={`/app/leases/${encodeURIComponent(id)}#deposit`} className="text-ui text-fg-muted hover:text-fg">Back to the lease</Link>;
}

function ReceiptBack({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <ReceiptBackInner params={params} />
    </Suspense>
  );
}
