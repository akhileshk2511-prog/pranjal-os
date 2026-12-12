import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ListingCard, ListingGrid, ListingRail, WhatsAppIcon } from '@/components/site/listing-card';
import { JsonLd } from '@/components/site/json-ld';
import { SearchForm } from '@/components/site/search-form';
import { PhoneIcon, waHref } from '@/components/site/site-header';
import { formatCount } from '@/lib/format';
import { getSiteOrg } from '@/modules/site/org';
import { allLocalityCounts, featuredListings, latestRentals, newProjectListings, publicLocalities } from '@/modules/site/search-queries';
import { organisationJsonLd, websiteJsonLd } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';

export async function generateMetadata(): Promise<Metadata> {
  const org = await getSiteOrg();
  const title = `${org.name}: flats for rent and sale in Andheri West, Mumbai`;
  return {
    title: { absolute: title },
    description:
      'Rent, buy or lease homes and offices in Andheri West, Lokhandwala, Versova, Oshiwara and nearby. Real photos, carpet area, prices and deposits. MahaRERA registered agent.',
    alternates: { canonical: siteUrl('/') },
    openGraph: { title, url: siteUrl('/'), type: 'website' },
  };
}


type CSSVars = React.CSSProperties & Record<`--${string}`, string | number>;

function Arrow({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function SectionHead({ id, eyebrow, title, action, dark = false }: { id: string; eyebrow: string; title: string; action?: React.ReactNode; dark?: boolean }) {
  return (
    <div className="reveal mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <p className={dark ? 'eyebrow text-brass' : 'eyebrow text-crimson-600'}>{eyebrow}</p>
        <h2 id={id} className={`mt-3 font-display text-section font-bold tracking-display text-balance ${dark ? 'text-white' : 'text-ink'}`}>{title}</h2>
      </div>
      {action}
    </div>
  );
}

function MoreLink({ href, children, dark = false }: { href: string; children: React.ReactNode; dark?: boolean }) {
  return (
    <Link
      href={href}
      className={`group inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-5 text-ui font-semibold transition-colors ${dark ? 'border-white/20 text-white hover:bg-white hover:text-navy' : 'border-sand-line text-ink hover:border-navy hover:bg-navy hover:text-white'}`}
    >
      {children}
      <Arrow className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
    </Link>
  );
}

const DIRECTORS = [
  { name: 'Meghna Gupta', initials: 'MG', role: 'Director' },
  { name: 'Roshan Gupta', initials: 'RG', role: 'Director, MahaRERA registered agent' },
];

const HEADLINE = ['Find', 'your', 'place', 'in', 'Andheri', 'West.'];

const STEPS = [
  { n: '01', title: 'Tell us what you need', body: 'Budget, BHK, area and move-in date. A WhatsApp message or a two minute call is enough.' },
  { n: '02', title: 'Get a shortlist that fits', body: 'Homes with real photos, carpet area, the full price or rent and the deposit, so you compare like for like.' },
  { n: '03', title: 'Visit and decide', body: 'See the homes you like with someone who knows the building and the lane, then take your time to choose.' },
];

export default async function HomePage() {
  const [org, localities, featured, areas, rentals, projects] = await Promise.all([
    getSiteOrg(), publicLocalities(), featuredListings(8), allLocalityCounts(), latestRentals(8), newProjectListings(6),
  ]);
  const wa = org.whatsapp ? waHref(org.whatsapp) : null;
  const totals = areas.reduce((t, a) => ({ rent: t.rent + a.rent, buy: t.buy + a.buy, commercial: t.commercial + a.commercial }), { rent: 0, buy: 0, commercial: 0 });
  const topAreas = [...areas].sort((a, b) => b.rent + b.buy + b.commercial - (a.rent + a.buy + a.commercial));
  const heroCards = featured.slice(0, 2);
  const stats = [
    { to: totals.rent, label: 'homes for rent' },
    { to: totals.buy, label: 'homes for sale' },
    { to: totals.commercial, label: 'commercial spaces' },
    { to: areas.length, label: 'neighbourhoods' },
  ].filter((x) => x.to > 0);

  return (
    <>
      <JsonLd data={[organisationJsonLd(org), websiteJsonLd(org)]} />

      {/* Hero: no photo on the critical path. LCP is the H1, painted in the first frame. */}
      <section className="relative isolate overflow-hidden bg-navy text-white">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="parallax absolute inset-0">
            <Image src="/stock/mumbai-sealink.webp" alt="" fill priority quality={60} sizes="100vw" className="object-cover object-[50%_60%] opacity-55" />
          </div>
          <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/85 to-navy/30" />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-navy to-transparent" />
          <div className="enter-fade absolute -right-32 top-1/3 size-[30rem] rounded-full bg-crimson-600/20 blur-3xl" style={{ '--d': 3 } as CSSVars} />
        </div>
        <div className="hero-out mx-auto grid max-w-7xl gap-10 px-4 pt-14 pb-16 sm:px-6 sm:pt-20 lg:grid-cols-[1.25fr_1fr] lg:items-center lg:gap-12 lg:pt-24 lg:pb-24">
          <div>
            <p className="enter eyebrow inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-white/80">
              <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-[#25D366] opacity-70" /><span className="relative inline-flex size-2 rounded-full bg-[#25D366]" /></span>
              <span className="sm:hidden">Andheri West, Mumbai</span>
              <span className="hidden sm:inline">Lokhandwala · Versova · Oshiwara · Juhu</span>
            </p>
            <h1 className="mt-6 font-display text-hero font-extrabold tracking-display text-balance">
              {HEADLINE.map((w, i) => (
                <span key={w + i} className={`word ${i >= 4 ? 'shine-text text-white' : ''}`} style={{ '--i': i } as CSSVars}>
                  {w}{i < HEADLINE.length - 1 ? ' ' : ''}
                </span>
              ))}
            </h1>
            <p className="enter mt-5 max-w-xl text-body-lg text-white/75" style={{ '--d': 4 } as CSSVars}>
              Homes and offices to rent, buy or lease, with real photos, carpet area and the full price up front. From people who know every lane.
            </p>
            <div className="enter mt-8 text-ink" style={{ '--d': 5 } as CSSVars}>
              <SearchForm localities={localities} defaultPurpose="rent" />
            </div>
            {stats.length ? (
              <dl className="enter mt-8 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4" style={{ '--d': 7 } as CSSVars}>
                {stats.map((s) => (
                  <div key={s.label}>
                    <dt className="sr-only">{s.label}</dt>
                    <dd>
                      <span className="count block font-display text-h1 font-bold" style={{ '--to': s.to } as CSSVars} aria-hidden />
                      <span className="sr-only">{formatCount(s.to)}</span>
                      <span className="text-ui-sm text-white/60">{s.label}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
          {heroCards.length ? (
            <div aria-label="Featured right now" role="region" className="relative hidden h-[600px] lg:block">
              {heroCards[1] ? (
                <div className="enter absolute right-0 top-20 w-[290px] rotate-[6deg]" style={{ '--d': 6 } as CSSVars}>
                  <div className="float" style={{ animationDelay: '-3s' }}>
                    <ListingCard listing={heroCards[1]} className="shadow-2xl" />
                  </div>
                </div>
              ) : null}
              <div className="enter absolute left-0 top-6 w-[320px] -rotate-[4deg]" style={{ '--d': 4 } as CSSVars}>
                <div className="float">
                  <ListingCard listing={heroCards[0]!} preload className="shadow-2xl" />
                </div>
              </div>
              <div className="enter absolute bottom-0 right-6 flex items-center gap-3 rounded-2xl bg-navy-800/90 px-4 py-3 text-ui-sm shadow-xl ring-1 ring-white/15 backdrop-blur-md" style={{ '--d': 8 } as CSSVars}>
                <span className="flex size-9 items-center justify-center rounded-full bg-[#25D366] text-navy"><WhatsAppIcon className="size-5" /></span>
                <span>Every listing has a WhatsApp button.<br /><span className="text-white/60">Ask about it in one tap.</span></span>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Neighbourhood marquee: pauses on hover, stops for reduced motion. */}
      {topAreas.length ? (
        <section aria-label="Neighbourhoods" className="marquee-wrap overflow-hidden border-b border-sand-line bg-ivory py-5">
          <div className="marquee flex w-max gap-3" style={{ '--marquee-dur': `${Math.max(24, topAreas.length * 4)}s` } as CSSVars}>
            {[0, 1].map((dup) => (
              <ul key={dup} className="flex gap-3" aria-hidden={dup === 1 || undefined}>
                {topAreas.map((a) => (
                  <li key={a.slug}>
                    <Link
                      href={`/areas/${a.slug}`}
                      tabIndex={dup === 1 ? -1 : undefined}
                      className="inline-flex min-h-11 items-center gap-3 rounded-full border border-sand-line bg-white px-5 font-display text-ui font-semibold text-ink transition-colors hover:border-navy hover:bg-navy hover:text-white"
                    >
                      {a.name}
                      <span className="rounded-full bg-sand px-2 py-0.5 text-caption text-slate tabular-nums">{formatCount(a.rent + a.buy + a.commercial)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </section>
      ) : null}

      {featured.length ? (
        <section aria-labelledby="featured" className="mx-auto max-w-7xl px-4 pt-20 pb-10 sm:px-6">
          <SectionHead id="featured" eyebrow="Handpicked" title="Featured homes this week" action={<MoreLink href="/rent">See all rentals</MoreLink>} />
          <ListingRail listings={featured} label="Featured homes" />
        </section>
      ) : null}

      {/* Browse by area: bento grid, the busiest areas get the big tiles. */}
      {topAreas.length ? (
        <section aria-labelledby="areas" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <SectionHead id="areas" eyebrow="Neighbourhoods" title="Every corner of Andheri West, and beyond" action={<MoreLink href="/areas">All areas</MoreLink>} />
          <ul className="grid auto-rows-[minmax(150px,auto)] grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {topAreas.slice(0, 9).map((a, i) => {
              const big = i === 0;
              return (
                <li
                  key={a.slug}
                  className={`reveal-scale ${big ? 'col-span-2 row-span-2' : ''}`}
                  style={{ '--d': i % 4 } as CSSVars}
                >
                  <Link
                    href={`/areas/${a.slug}`}
                    className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-3xl p-5 transition-all duration-500 sm:p-6 ${big ? 'bg-navy text-white' : 'bg-sand text-ink hover:bg-navy hover:text-white'}`}
                  >
                    {big ? (
                      <span aria-hidden className="absolute inset-0">
                        <Image src="/stock/exterior-tower.webp" alt="" fill quality={60} sizes="(min-width: 1024px) 620px, 100vw" className="object-cover opacity-60 transition-transform duration-700 group-hover:scale-105" />
                        <span className="absolute inset-0 bg-gradient-to-t from-navy via-navy/50 to-navy/10" />
                      </span>
                    ) : null}
                    <span className="relative flex items-start justify-between gap-3">
                      <span>
                        {big ? <span className="eyebrow mb-2 block text-white/70">Most homes right now</span> : null}
                        <span className={`font-display font-bold tracking-display ${big ? 'text-section' : 'text-h2'}`}>{a.name}</span>
                      </span>
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/15 transition-transform duration-500 group-hover:-rotate-45">
                        <Arrow />
                      </span>
                    </span>
                    <span className="relative mt-6 flex flex-wrap gap-2 text-ui-sm">
                      {a.rent ? <span className="rounded-full bg-white/80 px-3 py-1 font-semibold text-ink">{formatCount(a.rent)} to rent</span> : null}
                      {a.buy ? <span className="rounded-full bg-white/80 px-3 py-1 font-semibold text-ink">{formatCount(a.buy)} to buy</span> : null}
                      {a.commercial ? <span className="rounded-full bg-white/80 px-3 py-1 font-semibold text-ink">{formatCount(a.commercial)} commercial</span> : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {/* How it works: sticky heading, steps light up as they pass the middle of the screen. */}
      <section aria-labelledby="how" className="bg-ivory">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.2fr] lg:gap-16 lg:py-28">
          <div className="lg:sticky lg:top-32 lg:self-start">
            <p className="eyebrow text-crimson-600">How it works</p>
            <h2 id="how" className="mt-3 font-display text-section font-bold tracking-display text-balance text-ink">Renting or buying, without the runaround</h2>
            <p className="mt-4 max-w-md text-body-lg text-slate">Three simple steps. No sign up, no OTP walls, and you can reach a person at every step.</p>
            <div className="reveal-clip relative mt-8 hidden aspect-[4/3] overflow-hidden rounded-3xl lg:block">
              <Image src="/stock/interior-lounge.webp" alt="A bright, double-height living room" fill quality={60} sizes="(min-width: 1280px) 520px, 40vw" className="object-cover" />
            </div>
            {wa ? (
              <a href={wa} rel="nofollow" className="press mt-8 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#25D366] px-6 text-ui font-bold text-navy">
                <WhatsAppIcon className="size-5" /> Start on WhatsApp
              </a>
            ) : (
              <Link href="/contact" className="press mt-8 inline-flex min-h-12 items-center gap-2 rounded-full bg-navy px-6 text-ui font-bold text-white">Contact us</Link>
            )}
          </div>
          <ol className="flex flex-col gap-5">
            {STEPS.map((s) => (
              <li key={s.n} className="step-light reveal rounded-3xl bg-white p-6 ring-1 ring-sand-line sm:p-8">
                <span className="font-display text-display font-extrabold text-crimson-600/90 tabular-nums">{s.n}</span>
                <h3 className="mt-3 font-display text-h2 font-bold text-ink">{s.title}</h3>
                <p className="mt-2 text-body text-slate">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {rentals.length ? (
        <section aria-labelledby="rentals" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHead id="rentals" eyebrow="Just listed" title="Latest homes for rent" action={<MoreLink href="/rent?sort=newest">All new rentals</MoreLink>} />
          <ListingGrid listings={rentals} cols={4} />
        </section>
      ) : null}

      {projects.length ? (
        <section aria-labelledby="projects" className="relative overflow-hidden bg-navy py-20 text-white">
          <div aria-hidden className="absolute -left-24 top-10 size-96 rounded-full bg-brand-600/30 blur-3xl" />
          <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
            <SectionHead id="projects" dark eyebrow="New launches" title="New projects worth a visit" action={<MoreLink dark href="/new-projects">All new projects</MoreLink>} />
            <ListingRail listings={projects} label="New projects" />
          </div>
        </section>
      ) : null}

      {/* Facts about Pranjal: only what Pranjal has told us. */}
      {org.maharera || org.established || org.partners.length ? (
        <section aria-labelledby="trust" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHead id="trust" eyebrow="Why Pranjal" title="A local office you can check, call and walk into" />
          <ul className="grid gap-4 md:grid-cols-3">
            {org.maharera ? (
              <li className="reveal-clip flex flex-col rounded-3xl bg-sand p-7">
                <p className="eyebrow text-slate">MahaRERA registered agent</p>
                <p className="mt-4 font-display text-h1 font-bold text-ink tabular-nums">{org.maharera.number}</p>
                <a href="https://maharera.maharashtra.gov.in" rel="noopener nofollow" target="_blank" className="mt-auto inline-flex min-h-11 items-center gap-2 pt-6 text-ui font-semibold text-primary hover:underline">
                  Verify on MahaRERA <Arrow />
                </a>
              </li>
            ) : null}
            {org.established ? (
              <li className="reveal-clip flex flex-col rounded-3xl bg-navy p-7 text-white" style={{ '--d': 1 } as CSSVars}>
                <p className="eyebrow text-brass">Working in Andheri West</p>
                <p className="mt-4 font-display text-display font-extrabold">Since {org.established}</p>
                <p className="mt-auto pt-6 text-ui-sm text-white/60">As shared by Pranjal Properties</p>
              </li>
            ) : null}
            {org.partners.length ? (
              <li className="reveal-clip flex flex-col rounded-3xl bg-ivory p-7 ring-1 ring-sand-line" style={{ '--d': 2 } as CSSVars}>
                <p className="eyebrow text-slate">Works with developers including</p>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {org.partners.map((p) => (
                    <li key={p} className="rounded-full bg-white px-4 py-2 font-display text-ui font-semibold text-ink ring-1 ring-sand-line">{p}</li>
                  ))}
                </ul>
                <p className="mt-auto pt-6 text-ui-sm text-slate">As shared by Pranjal Properties</p>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}

      {/* Tools */}
      <section aria-label="Tools and guides" className="mx-auto grid max-w-7xl gap-4 px-4 pb-20 sm:px-6 md:grid-cols-2">
        {[
          { href: '/calculators', eyebrow: 'Plan your budget', title: 'EMI, stamp duty and rent versus buy calculators for Mumbai', cta: 'Open calculators' },
          { href: '/blog', eyebrow: 'Guides and news', title: 'Area guides and practical tips for renting and buying', cta: 'Read the blog' },
        ].map((c, i) => (
          <Link key={c.href} href={c.href} className="lift reveal group flex flex-col justify-between gap-10 rounded-3xl bg-white p-7 ring-1 ring-sand-line sm:p-9" style={{ '--d': i } as CSSVars}>
            <div>
              <p className="eyebrow text-crimson-600">{c.eyebrow}</p>
              <p className="mt-3 font-display text-h2 font-bold text-ink text-balance">{c.title}</p>
            </div>
            <span className="inline-flex items-center gap-2 text-ui font-semibold text-ink">
              {c.cta}
              <span className="flex size-9 items-center justify-center rounded-full bg-sand transition-all duration-300 group-hover:translate-x-1 group-hover:bg-navy group-hover:text-white"><Arrow /></span>
            </span>
          </Link>
        ))}
      </section>

      {/* Closing call to action */}
      <section aria-labelledby="contact" className="px-4 pb-20 sm:px-6">
        <div className="reveal-clip relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-navy px-6 py-14 text-white sm:px-12 sm:py-20">
          <div aria-hidden className="absolute inset-0">
            <div className="parallax absolute -inset-y-10 inset-x-0">
              <Image src="/stock/mumbai-gateway-dusk.webp" alt="" fill quality={60} sizes="(min-width: 1280px) 1280px, 100vw" className="object-cover opacity-40" />
            </div>
            <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/90 to-navy/50" />
          </div>
          <div className="relative grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:items-end">
            <div>
              <p className="eyebrow text-brass">Talk to a person</p>
              <h2 id="contact" className="mt-3 font-display text-section font-bold tracking-display text-balance">Looking for something specific? Tell Meghna or Roshan.</h2>
              <p className="mt-4 max-w-xl text-body-lg text-white/70">Share what you need and get a shortlist of options.{org.address ? ` Or drop by the office: ${org.address}.` : ''}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                {wa ? (
                  <a href={wa} rel="nofollow" className="press inline-flex min-h-12 items-center gap-2 rounded-full bg-[#25D366] px-6 text-ui font-bold text-navy">
                    <WhatsAppIcon className="size-5" /> WhatsApp us
                  </a>
                ) : null}
                {org.phone ? (
                  <a href={`tel:${org.phone}`} className="press inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 text-ui font-bold text-navy"><PhoneIcon /> Call</a>
                ) : null}
                <Link href="/contact" className="press inline-flex min-h-12 items-center rounded-full border border-white/25 px-6 text-ui font-semibold text-white hover:bg-white/10">Contact us</Link>
                <Link href="/sell-or-rent-your-property" className="press inline-flex min-h-12 items-center rounded-full border border-white/25 px-6 text-ui font-semibold text-white hover:bg-white/10">List your property</Link>
              </div>
            </div>
            <ul className="flex flex-col gap-3">
              {DIRECTORS.map((d) => (
                <li key={d.name} className="flex items-center gap-4 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10 backdrop-blur">
                  <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-crimson-600 font-display text-h3 font-bold">{d.initials}</span>
                  <span>
                    <span className="block font-display text-body font-semibold">{d.name}</span>
                    <span className="block text-ui-sm text-white/60">{d.role}</span>
                  </span>
                </li>
              ))}
              <li><Link href="/team" className="inline-flex min-h-11 items-center gap-2 text-ui font-semibold text-white/80 hover:text-white">Meet the team <Arrow /></Link></li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
