// Server-rendered sections of the listing detail page. No client JS.
import Image from 'next/image';
import Link from 'next/link';
import { formatDate } from '@/lib/format';
import { buildingPath, projectPath } from '@/modules/site/urls';
import { buildFacts, priceView, type Fact } from './facts';
import type { PublicListing } from './types';

export function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="font-display text-h3 font-semibold text-ink">
      {children}
    </h2>
  );
}

export function PriceBlock({ l }: { l: PublicListing }) {
  const p = priceView(l);
  return (
    <div className="space-y-1" data-testid="price-block">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display text-h2 font-bold text-ink tabular-nums">{p.main}</span>
        {p.qualifier && <span className="text-ui-sm font-semibold text-slate">{p.qualifier}</span>}
        {p.perSqft && <span className="text-ui-sm text-slate tabular-nums">{p.perSqft}</span>}
      </p>
      {p.secondary.length > 0 && <p className="text-ui-sm text-ink tabular-nums">{p.secondary.join(' · ')}</p>}
      {p.reducedBy && <p className="text-ui-sm font-semibold text-crimson-700">{p.reducedBy}</p>}
    </div>
  );
}

export function FactsGrid({ l }: { l: PublicListing }) {
  const facts: Fact[] = buildFacts(l);
  if (!facts.length) return null;
  return (
    <section aria-labelledby="facts-h" className="space-y-3">
      <H2 id="facts-h">Key details</H2>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        {facts.map((f) => (
          <div key={f.label} className="border-b border-line pb-2">
            <dt className="text-caption text-slate">{f.label}</dt>
            <dd className="text-ui font-semibold text-ink tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Description({ l }: { l: PublicListing }) {
  if (!l.description && !l.highlights.length) return null;
  return (
    <section aria-labelledby="desc-h" className="space-y-3">
      <H2 id="desc-h">About this property</H2>
      {l.highlights.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-body text-ink">
          {l.highlights.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      )}
      {l.description?.split(/\n{2,}/).map((para, i) => (
        <p key={i} className="whitespace-pre-line text-body text-ink">
          {para}
        </p>
      ))}
    </section>
  );
}

export function Amenities({ l }: { l: PublicListing }) {
  if (!l.amenities.length) return null;
  return (
    <section aria-labelledby="amen-h" className="space-y-3">
      <H2 id="amen-h">Amenities</H2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {l.amenities.map((a) => (
          <li key={a.key} className="flex items-center gap-2 text-ui-sm text-ink">
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0 text-success-text" fill="currentColor"><path d="M7.6 14.2 3.4 10l1.4-1.4 2.8 2.8 7.6-7.6L16.6 5z" /></svg>
            {a.name}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BuildingInfo({ l }: { l: PublicListing }) {
  const b = l.building;
  if (!b) return null;
  const bits = [
    b.yearBuilt ? `Built in ${b.yearBuilt}` : null,
    b.totalFloors ? `${b.totalFloors} floors` : null,
    b.ocStatus === 'received' ? 'OC received' : null,
    b.landmark ? `Near ${b.landmark}` : null,
  ].filter(Boolean);
  return (
    <section aria-labelledby="bldg-h" className="space-y-2 rounded-lg border border-line p-4">
      <H2 id="bldg-h">{b.name}</H2>
      {bits.length > 0 && <p className="text-ui-sm text-slate">{bits.join(' · ')}</p>}
      {b.description && <p className="line-clamp-4 text-body text-ink">{b.description}</p>}
      {b.isPublished && (
        <Link href={buildingPath(b.slug)} prefetch={false} className="inline-flex min-h-11 items-center text-ui-sm font-semibold text-primary hover:underline">
          More about {b.name} and other homes here
        </Link>
      )}
    </section>
  );
}

export function ProjectRera({ l }: { l: PublicListing }) {
  const p = l.project;
  if (!p) return null;
  return (
    <section aria-labelledby="rera-h" className="space-y-2 rounded-lg border border-line bg-neutral-50 p-4">
      <H2 id="rera-h">MahaRERA</H2>
      <p className="text-body text-ink">
        {p.isPublished ? (
          <Link href={projectPath(p.slug)} prefetch={false} className="font-semibold text-primary hover:underline">
            {p.name}
          </Link>
        ) : (
          <span className="font-semibold">{p.name}</span>
        )}
        {p.possessionDate ? ` · Possession ${formatDate(p.possessionDate)}` : ''}
      </p>
      {p.reraNumbers.length > 0 ? (
        <p className="text-ui-sm text-ink">
          Registration: <span className="font-semibold tabular-nums">{p.reraNumbers.join(', ')}</span>
          {p.reraCheckedAt ? ` (checked ${formatDate(p.reraCheckedAt)})` : ''}. Verify on{' '}
          <a href="https://maharera.maharashtra.gov.in" rel="noopener noreferrer" target="_blank" className="text-primary underline">
            maharera.maharashtra.gov.in
          </a>
          .
        </p>
      ) : (
        <p className="text-ui-sm text-slate">Registration number to be confirmed.</p>
      )}
    </section>
  );
}

export function TrustLine({ l }: { l: PublicListing }) {
  if (!l.verifiedAt && !l.lastVisitedAt) return null;
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-ui-sm text-success-text" data-testid="trust-line">
      {l.verifiedAt && <span>Verified by Pranjal on {formatDate(l.verifiedAt)}</span>}
      {l.lastVisitedAt && <span className="text-slate">Last visited by our agent on {formatDate(l.lastVisitedAt)}</span>}
    </p>
  );
}

export function AgentCard({ l, orgName }: { l: PublicListing; orgName: string }) {
  const a = l.agent;
  return (
    <div className="flex items-center gap-3">
      {a?.avatarUrl ? (
        <Image src={a.avatarUrl} alt="" width={48} height={48} className="size-12 rounded-full object-cover" />
      ) : (
        <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-brand-50 font-display text-h4 font-semibold text-primary">
          {(a?.name ?? orgName).charAt(0)}
        </span>
      )}
      <div className="min-w-0">
        <p className="font-semibold text-ink">{a?.name ?? orgName}</p>
        <p className="text-ui-sm text-slate">
          {a ? [a.title ?? 'Property advisor', a.languages.length ? `Speaks ${a.languages.join(', ')}` : null].filter(Boolean).join(' · ') : 'Our team will help you'}
        </p>
      </div>
    </div>
  );
}

export function FaqBlock({ faqs }: { faqs: { q: string; a: string }[] }) {
  if (!faqs.length) return null;
  return (
    <section aria-labelledby="faq-h" className="space-y-3">
      <H2 id="faq-h">Questions buyers and tenants ask</H2>
      <div className="divide-y divide-line rounded-lg border border-line">
        {faqs.map((f) => (
          <details key={f.q} className="group p-4">
            <summary className="flex min-h-6 cursor-pointer list-none items-center justify-between gap-3 font-semibold text-ink">
              {f.q}
              <span aria-hidden className="text-slate transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
            </summary>
            <p className="mt-2 text-body text-ink">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function StatusBanner({ l }: { l: PublicListing }) {
  const text =
    l.status === 'rented' ? 'This property has been let out.' : l.status === 'sold' ? 'This property has been sold.' : l.status === 'under_offer' ? 'An offer is under discussion on this property.' : l.status === 'on_hold' ? 'This property is on hold right now.' : null;
  if (!text) return null;
  return (
    <p role="status" className="rounded-md bg-crimson-50 px-4 py-3 text-ui-sm font-semibold text-crimson-700">
      {text} See similar homes below, or ask us to alert you when one comes up.
    </p>
  );
}

const ctaBase = 'inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-ui-sm font-semibold focus-visible:shadow-focus focus-visible:outline-none';

/** Contact actions. `sticky` renders the fixed mobile bar; otherwise an inline row for the sidebar. */
export function ContactActions({ code, sticky = false }: { code: string; sticky?: boolean }) {
  const links = (
    <>
      <a href={`/api/wa/${code}`} rel="nofollow" className={`${ctaBase} bg-[#137A50] text-white hover:bg-[#0F6342]`} data-testid="cta-whatsapp">
        WhatsApp
      </a>
      <a href={`/api/call/${code}`} rel="nofollow" className={`${ctaBase} border border-line bg-white text-ink hover:bg-neutral-50`}>
        Call
      </a>
      <a href="#visit" className={`${ctaBase} bg-primary text-white hover:bg-brand-700`}>
        Schedule a visit
      </a>
    </>
  );
  if (!sticky) return <div className="flex gap-2">{links}</div>;
  return (
    <nav data-listing-bar aria-label="Contact about this property" className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-line bg-white/95 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur lg:hidden">
      {links}
    </nav>
  );
}
