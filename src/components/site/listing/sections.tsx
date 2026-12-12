// Server-rendered sections of the listing detail page. No client JS.
import Image from 'next/image';
import Link from 'next/link';
import { formatDate } from '@/lib/format';
import { buildingPath, projectPath } from '@/modules/site/urls';
import { buildFacts, priceView, type Fact } from './facts';
import type { PublicListing } from './types';

export function H2({ id, children, eyebrow }: { id: string; children: React.ReactNode; eyebrow?: string }) {
  return (
    <div>
      {eyebrow ? <p className="eyebrow mb-2 text-crimson-600">{eyebrow}</p> : null}
      <h2 id={id} className="font-display text-h2 font-bold tracking-[-0.02em] text-ink">
        {children}
      </h2>
    </div>
  );
}

const ICON_PATHS: Record<string, string> = {
  Type: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6',
  'Carpet area': 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  'Built-up area': 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  'Super built-up': 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  Floor: 'M4 20h16M6 20V8h12v12M9 12h2M13 12h2M9 16h2M13 16h2M9 4h6',
  Bathrooms: 'M4 12h16v2a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-2ZM6 12V6a2 2 0 0 1 4 0M7 19l-1 2M17 19l1 2',
  Balconies: 'M4 11h16M5 11v9M19 11v9M9 11v9M15 11v9M4 20h16M7 11V5h10v6',
  Facing: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 8l2.5 6.5L12 13l-2.5 1.5Z',
  View: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  Furnishing: 'M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v4H3v-4ZM6 17v2M18 17v2',
  Parking: 'M5 4h9a5 5 0 0 1 0 10H9v6H5V4Zm4 4v2h5',
  Workstations: 'M3 5h18v11H3zM8 20h8M12 16v4',
  Cabins: 'M4 20V4h10v16M14 9h6v11M8 8h2M8 12h2M8 16h2',
  'Power load': 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  'Building age': 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  OC: 'M9 12l2 2 4-4M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6l7-3Z',
  Deposit: 'M3 7h18v10H3zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4M6 10v4M18 10v4',
  Maintenance: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-2.5 2.5-2.5Z',
  'Lock-in': 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4',
  'Available from': 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  Possession: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  Suits: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a6 6 0 0 0-4-5.6',
  Pets: 'M5 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM19 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM9 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM15 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM12 11c-3 0-5 4-5 6a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3c0-2-2-6-5-6Z',
  'Property tax': 'M6 3h12v18l-3-2-3 2-3-2-3 2V3ZM9 8h6M9 12h6',
  MahaRERA: 'M9 12l2 2 4-4M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6l7-3Z',
};

function FactIcon({ label }: { label: string }) {
  return (
    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-navy ring-1 ring-sand-line sm:size-10">
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={ICON_PATHS[label] ?? 'M12 8v4M12 16h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18'} />
      </svg>
    </span>
  );
}

export function PriceBlock({ l }: { l: PublicListing }) {
  const p = priceView(l);
  return (
    <div className="space-y-2" data-testid="price-block">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display text-[clamp(2rem,1.5rem+2vw,2.75rem)] font-extrabold leading-none tracking-[-0.02em] text-crimson-600 tabular-nums">{p.main}</span>
        {p.qualifier && <span className="rounded-full bg-sand px-3 py-1 text-ui-sm font-semibold text-ink">{p.qualifier}</span>}
        {p.perSqft && <span className="text-ui-sm text-slate tabular-nums">{p.perSqft}</span>}
      </p>
      {p.secondary.length > 0 && <p className="text-ui text-ink tabular-nums">{p.secondary.join(' · ')}</p>}
      {p.reducedBy && <p className="inline-flex rounded-full bg-crimson-50 px-3 py-1 text-ui-sm font-semibold text-crimson-700">{p.reducedBy}</p>}
    </div>
  );
}

export function FactsGrid({ l }: { l: PublicListing }) {
  const facts: Fact[] = buildFacts(l);
  if (!facts.length) return null;
  return (
    <section aria-labelledby="facts-h" className="reveal space-y-5">
      <H2 id="facts-h" eyebrow="At a glance">Key details</H2>
      <dl className="grid grid-cols-2 gap-2 sm:gap-2.5 xl:grid-cols-3">
        {facts.map((f) => (
          <div key={f.label} className="flex flex-col gap-2 rounded-2xl bg-ivory p-3 ring-1 ring-sand-line transition-colors hover:bg-sand sm:flex-row sm:items-center sm:gap-3">
            <FactIcon label={f.label} />
            <div className="min-w-0">
              <dt className="text-caption text-slate">{f.label}</dt>
              <dd className="text-ui font-semibold text-ink tabular-nums [overflow-wrap:anywhere]">{f.value}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Description({ l }: { l: PublicListing }) {
  if (!l.description && !l.highlights.length) return null;
  return (
    <section aria-labelledby="desc-h" className="reveal space-y-4">
      <H2 id="desc-h" eyebrow="The home">About this property</H2>
      {l.highlights.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {l.highlights.map((h) => (
            <li key={h} className="flex items-start gap-2.5 rounded-2xl bg-white p-3 text-ui text-ink ring-1 ring-sand-line">
              <span aria-hidden className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-crimson-600 text-white">
                <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
              </span>
              {h}
            </li>
          ))}
        </ul>
      )}
      {l.description?.split(/\n{2,}/).map((para, i) => (
        <p key={i} className="max-w-[68ch] whitespace-pre-line text-body-lg leading-relaxed text-ink/85">
          {para}
        </p>
      ))}
    </section>
  );
}

export function Amenities({ l }: { l: PublicListing }) {
  if (!l.amenities.length) return null;
  return (
    <section aria-labelledby="amen-h" className="reveal space-y-5">
      <H2 id="amen-h" eyebrow="Living here">Amenities</H2>
      <ul className="flex flex-wrap gap-2">
        {l.amenities.map((a) => (
          <li key={a.key} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 text-ui-sm font-medium text-ink ring-1 ring-sand-line">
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
    <section aria-labelledby="bldg-h" className="reveal-clip space-y-3 rounded-3xl bg-navy p-6 text-white sm:p-8">
      <p className="eyebrow text-brass">The building</p>
      <h2 id="bldg-h" className="font-display text-h2 font-bold tracking-[-0.02em]">{b.name}</h2>
      {bits.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {bits.map((x) => (
            <li key={x} className="rounded-full bg-white/10 px-3 py-1 text-ui-sm text-white/90 ring-1 ring-white/15">{x}</li>
          ))}
        </ul>
      )}
      {b.description && <p className="line-clamp-4 max-w-[68ch] text-body text-white/75">{b.description}</p>}
      {b.isPublished && (
        <Link href={buildingPath(b.slug)} prefetch={false} className="group inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-ui-sm font-semibold text-navy transition-colors hover:bg-sand">
          More about {b.name} and other homes here
          <svg viewBox="0 0 24 24" aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
      )}
    </section>
  );
}

export function ProjectRera({ l }: { l: PublicListing }) {
  const p = l.project;
  if (!p) return null;
  return (
    <section aria-labelledby="rera-h" className="reveal space-y-3 rounded-3xl bg-sand p-6 sm:p-8">
      <H2 id="rera-h" eyebrow="Check before you pay">MahaRERA</H2>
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
    <p className="flex flex-wrap gap-2 text-ui-sm" data-testid="trust-line">
      {l.verifiedAt && (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#137A50]/10 px-3 py-1.5 font-semibold text-success-text">
          <svg viewBox="0 0 24 24" className="size-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
          Verified by Pranjal on {formatDate(l.verifiedAt)}
        </span>
      )}
      {l.lastVisitedAt && <span className="inline-flex items-center rounded-full bg-ivory px-3 py-1.5 text-slate ring-1 ring-sand-line">Last visited by our agent on {formatDate(l.lastVisitedAt)}</span>}
    </p>
  );
}

export function AgentCard({ l, orgName }: { l: PublicListing; orgName: string }) {
  const a = l.agent;
  return (
    <div className="flex items-center gap-3">
      {a?.avatarUrl ? (
        <Image src={a.avatarUrl} alt="" width={48} height={48} className="size-12 rounded-full object-cover ring-2 ring-white" />
      ) : (
        <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-crimson-600 font-display text-h4 font-bold text-white">
          {(a?.name ?? orgName).charAt(0)}
        </span>
      )}
      <div className="min-w-0">
        <p className="font-display font-semibold text-ink">{a?.name ?? orgName}</p>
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
    <section aria-labelledby="faq-h" className="reveal space-y-5">
      <H2 id="faq-h" eyebrow="Good to know">Questions buyers and tenants ask</H2>
      <div className="space-y-2">
        {faqs.map((f) => (
          <details key={f.q} className="group rounded-2xl bg-white p-5 ring-1 ring-sand-line transition-colors open:bg-ivory">
            <summary className="flex min-h-6 cursor-pointer list-none items-center justify-between gap-3 font-display font-semibold text-ink [&::-webkit-details-marker]:hidden">
              {f.q}
              <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sand text-ink transition-transform duration-300 group-open:rotate-45 motion-reduce:transition-none">+</span>
            </summary>
            <p className="mt-3 text-body text-ink/85">{f.a}</p>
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
    <p role="status" className="rounded-2xl bg-crimson-50 px-5 py-4 text-ui-sm font-semibold text-crimson-700 ring-1 ring-crimson-100">
      {text} See similar homes below, or ask us to alert you when one comes up.
    </p>
  );
}

const ctaBase = 'press inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-ui-sm font-semibold transition-colors focus-visible:shadow-focus focus-visible:outline-none';

/** Contact actions. `sticky` renders the fixed mobile bar; otherwise an inline row for the sidebar. */
export function ContactActions({ code, sticky = false }: { code: string; sticky?: boolean }) {
  const links = (
    <>
      <a href={`/api/wa/${code}`} rel="nofollow" className={`${ctaBase} bg-[#25D366] font-bold text-navy hover:bg-[#1FBF5B]`} data-testid="cta-whatsapp">
        <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Z" /></svg>
        WhatsApp
      </a>
      <a href={`/api/call/${code}`} rel="nofollow" className={`${ctaBase} bg-white text-ink ring-1 ring-sand-line hover:bg-ivory`}>
        <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" /></svg>
        Call
      </a>
      <a href="#visit" className={`${ctaBase} bg-navy text-white hover:bg-navy-800`}>
        Book a visit
      </a>
    </>
  );
  if (!sticky) return <div className="grid grid-cols-2 gap-2 [&>a:last-child]:col-span-2">{links}</div>;
  return (
    <nav data-listing-bar aria-label="Contact about this property" className="fixed inset-x-3 bottom-3 z-30 flex gap-1.5 rounded-full bg-white/95 p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_12px_40px_-8px_rgb(1_27_48/0.35)] ring-1 ring-sand-line backdrop-blur lg:hidden">
      {links}
    </nav>
  );
}
