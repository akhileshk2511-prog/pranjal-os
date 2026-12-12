import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatCount, formatDate, formatINR, formatTime } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { BUDGET_REACTION_LABEL, LISTING_STATUS_LABEL, OFFER_STATUS_LABEL, VISIT_STATUS_LABEL, listingPrice } from '@/modules/portal/owner/format';
import { OWNER_NAV } from '@/modules/portal/owner/nav';
import { getOwnerListing } from '@/modules/portal/owner/queries';
import { PortalShell, PortalSkeleton } from '@/modules/portal/shell/portal-shell';

export const metadata = { title: 'Listing' };

const MADE_BY: Record<string, string> = { buyer: 'Buyer', tenant: 'Tenant', seller: 'You', landlord: 'You' };

function Section({ title, count, children, testId }: { title: string; count: number; children: React.ReactNode; testId: string }) {
  return (
    <section className="mt-6" data-testid={testId}>
      <h2 className="mb-2 font-display text-h4 font-bold">
        {title} <span className="text-fg-muted tabular-nums">({formatCount(count)})</span>
      </h2>
      {children}
    </section>
  );
}

const Empty = ({ text }: { text: string }) => <p className="rounded-md border border-dashed border-border p-4 text-center text-ui text-fg-muted">{text}</p>;

async function Body({ params }: { params: PageProps<'/portal/owner/listings/[code]'>['params'] }) {
  const [s, { code }] = await Promise.all([requirePortalSession('owner'), params]);
  const d = await getOwnerListing(s, code);
  if (!d) notFound();
  const l = d.listing;
  return (
    <PortalShell session={s} nav={OWNER_NAV} active="/portal/owner">
      <Link href="/portal/owner" className="mb-3 inline-flex items-center gap-1 text-ui text-fg-muted hover:text-fg">
        <ChevronLeft className="size-4" aria-hidden /> All listings
      </Link>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-h3 font-bold" data-testid="owner-listing-title">{l.title}</h1>
          <div className="text-caption text-fg-muted">
            {l.code}
            {l.place ? ` · ${l.place}` : ''}
            {d.agent ? ` · Agent: ${d.agent.name}` : ''}
          </div>
        </div>
        <Badge variant={l.status === 'available' ? 'success' : 'neutral'}>{LISTING_STATUS_LABEL[l.status] ?? l.status}</Badge>
      </div>
      <div className="mt-1 text-body-lg font-medium tabular-nums">{listingPrice(l)}</div>
      {l.href ? (
        <a href={l.href} className="text-ui text-primary underline-offset-4 hover:underline" target="_blank" rel="noopener">
          See it on the website
        </a>
      ) : null}
      <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
        {[
          ['Views', l.views],
          ['Enquiries', l.enquiries],
          ['Visits', l.visits],
          ['Shares', l.shares],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-md border border-border bg-surface py-2">
            <dt className="text-caption text-fg-muted">{k}</dt>
            <dd className="font-display text-h4 font-bold tabular-nums">{formatCount(v as number)}</dd>
          </div>
        ))}
      </dl>

      <Section title="Offers" count={d.offers.length} testId="owner-offers">
        {d.offers.length ? (
          <ul className="divide-y divide-border rounded-md border border-border bg-surface">
            {d.offers.map((o) => (
              <li key={o.id} className="flex items-start justify-between gap-3 p-3" data-testid="owner-offer">
                <div>
                  <div className="font-medium tabular-nums">{formatINR(o.amountPaise)}</div>
                  <div className="text-caption text-fg-muted">
                    {MADE_BY[o.madeBy] ?? o.madeBy} · {formatDate(o.at)}
                    {o.terms ? ` · ${o.terms}` : ''}
                  </div>
                </div>
                <Badge variant={o.status === 'accepted' ? 'success' : o.status === 'made' || o.status === 'countered' ? 'warning' : 'neutral'}>{OFFER_STATUS_LABEL[o.status] ?? o.status}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <Empty text="No offers yet." />
        )}
      </Section>

      <Section title="Site visits" count={d.visits.length} testId="owner-visits">
        {d.visits.length ? (
          <ul className="space-y-2">
            {d.visits.map((v) => (
              <li key={v.id} className="rounded-md border border-border bg-surface p-3" data-testid="owner-visit">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-medium">{v.who}</div>
                    <div className="text-caption text-fg-muted">
                      {formatDate(v.at)}, {formatTime(v.at)} · with {v.agent}
                    </div>
                  </div>
                  <Badge variant={v.status === 'completed' ? 'success' : v.status === 'no_show' || v.status === 'cancelled' ? 'neutral' : 'info'}>{VISIT_STATUS_LABEL[v.status] ?? v.status}</Badge>
                </div>
                {v.feedback.map((f, i) => (
                  <div key={i} className="mt-2 rounded-sm bg-neutral-50 p-2 text-ui" data-testid="owner-visit-feedback">
                    {f.interest != null ? <div>Interest: {f.interest} of 5</div> : null}
                    {f.budget ? <div>{BUDGET_REACTION_LABEL[f.budget] ?? f.budget}</div> : null}
                    {f.liked ? <div>Liked: {f.liked}</div> : null}
                    {f.disliked ? <div>Not so keen on: {f.disliked}</div> : null}
                    {f.comments ? <div className="text-fg-muted">{f.comments}</div> : null}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <Empty text="No site visits yet." />
        )}
      </Section>

      <Section title="Enquiries" count={d.enquiries.length} testId="owner-enquiries">
        {d.enquiries.length ? (
          <ul className="divide-y divide-border rounded-md border border-border bg-surface">
            {d.enquiries.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-2 text-ui" data-testid="owner-enquiry">
                <span className="font-medium">{e.who}</span>
                <span className="text-caption text-fg-muted">
                  {e.source} · {formatDate(e.at)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty text="No enquiries yet." />
        )}
      </Section>

      {d.priceChanges.length ? (
        <Section title="Price changes" count={d.priceChanges.length} testId="owner-prices">
          <ul className="divide-y divide-border rounded-md border border-border bg-surface text-ui">
            {d.priceChanges.map((p, i) => (
              <li key={i} className="flex justify-between px-3 py-2 tabular-nums">
                <span>
                  {p.fromPaise != null ? formatINR(p.fromPaise) : 'Not set'} to {p.toPaise != null ? formatINR(p.toPaise) : 'Not set'}
                </span>
                <span className="text-caption text-fg-muted">{formatDate(p.at)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </PortalShell>
  );
}

export default function OwnerListingPage({ params }: PageProps<'/portal/owner/listings/[code]'>) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body params={params} />
    </Suspense>
  );
}
