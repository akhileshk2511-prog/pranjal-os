import type { Metadata } from 'next';
import { getImageProps } from 'next/image';
import Link from 'next/link';
import { ListingGrid } from '@/components/site/listing-card';
import { JsonLd } from '@/components/site/json-ld';
import { SearchForm } from '@/components/site/search-form';
import { waHref } from '@/components/site/site-header';
import { formatCount } from '@/lib/format';
import { getSiteOrg } from '@/modules/site/org';
import { allLocalityCounts, featuredListings, latestRentals, newProjectListings, publicLocalities } from '@/modules/site/search-queries';
import { organisationJsonLd, websiteJsonLd } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';

const HERO_SRC = '/seed/photos/placeholder-01-living.jpg';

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

/**
 * Dimmed hero photo for tablet and desktop only. Phones get the plain dark band, so their LCP is the
 * H1 text in the first paint (no image download on the critical path). <picture> with a media source
 * means phones fetch nothing; wider screens fetch it eagerly at high priority.
 */
function HeroBackdrop() {
  const { props } = getImageProps({ src: HERO_SRC, alt: '', fill: true, quality: 60, sizes: '100vw' });
  return (
    <picture>
      <source media="(min-width: 640px)" srcSet={props.srcSet} sizes={props.sizes} />
      <img
        src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
        alt=""
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 -z-10 size-full object-cover opacity-45"
      />
    </picture>
  );
}

function Section({ id, title, action, children }: { id: string; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 id={id} className="font-display text-h3 text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="shrink-0 text-ui font-semibold text-primary hover:underline">
      {children}
    </Link>
  );
}

const DIRECTORS = [
  { name: 'Meghna Gupta', initials: 'MG', role: 'Director' },
  { name: 'Roshan Gupta', initials: 'RG', role: 'Director, MahaRERA registered agent' },
];

export default async function HomePage() {
  const [org, localities, featured, areas, rentals, projects] = await Promise.all([
    getSiteOrg(), publicLocalities(), featuredListings(6), allLocalityCounts(), latestRentals(8), newProjectListings(4),
  ]);
  const wa = org.whatsapp ? waHref(org.whatsapp) : null;

  return (
    <>
      <JsonLd data={[organisationJsonLd(org), websiteJsonLd(org)]} />

      {/* Hero: static image, no video. The photo is the LCP element and is preloaded. */}
      <section className="relative isolate overflow-hidden bg-ink">
        <HeroBackdrop />
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pt-12 pb-10 sm:px-6 sm:pt-20 sm:pb-16">
          <div className="max-w-2xl text-white">
            <h1 className="font-display text-h1 text-balance">Homes and offices in Andheri West, with people who know every lane</h1>
            <p className="mt-3 text-ui text-white/90">
              Rent, buy or lease in Lokhandwala, Versova, Oshiwara, Juhu and nearby. Real photos, carpet area and the full price, up front.
            </p>
          </div>
          <div className="max-w-4xl">
            <SearchForm localities={localities} defaultPurpose="rent" />
          </div>
        </div>
      </section>

      {/* Trust strip: facts per Pranjal only. */}
      <section aria-label="About Pranjal Properties" className="border-b border-line bg-canvas-alt">
        <ul className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-4 text-ui-sm text-slate sm:px-6">
          {org.established ? <li><strong className="text-ink">Since {org.established}</strong> (per Pranjal)</li> : null}
          {org.maharera ? (
            <li>
              MahaRERA agent <strong className="text-ink tabular-nums">{org.maharera.number}</strong>
            </li>
          ) : null}
          {org.partners.length ? (
            <li>
              Works with developers including <span className="text-ink">{org.partners.join(', ')}</span> (per Pranjal)
            </li>
          ) : null}
        </ul>
      </section>

      {featured.length ? (
        <Section id="featured" title="Featured properties" action={<MoreLink href="/rent">See all rentals</MoreLink>}>
          <ListingGrid listings={featured} />
        </Section>
      ) : null}

      <Section id="areas" title="Browse by area">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {areas.map((a) => (
            <li key={a.slug} className="rounded-lg border border-line bg-white p-3 shadow-xs">
              <Link href={`/areas/${a.slug}`} className="font-semibold text-ink hover:text-primary">{a.name}</Link>
              <ul className="mt-1 text-ui-sm">
                {a.rent ? <li><Link href={`/rent/${a.slug}`} className="inline-flex min-h-8 items-center text-slate hover:text-primary">{formatCount(a.rent)} for rent</Link></li> : null}
                {a.buy ? <li><Link href={`/buy/${a.slug}`} className="inline-flex min-h-8 items-center text-slate hover:text-primary">{formatCount(a.buy)} for sale</Link></li> : null}
                {a.commercial ? <li><Link href={`/commercial/${a.slug}`} className="inline-flex min-h-8 items-center text-slate hover:text-primary">{formatCount(a.commercial)} commercial</Link></li> : null}
              </ul>
            </li>
          ))}
        </ul>
      </Section>

      {rentals.length ? (
        <Section id="rentals" title="Latest rentals" action={<MoreLink href="/rent?sort=newest">All new rentals</MoreLink>}>
          <ListingGrid listings={rentals} />
        </Section>
      ) : null}

      {projects.length ? (
        <Section id="projects" title="New projects" action={<MoreLink href="/new-projects">All new projects</MoreLink>}>
          <ListingGrid listings={projects} />
        </Section>
      ) : null}

      <Section id="team" title="Meet Meghna and Roshan">
        <ul className="grid gap-4 sm:grid-cols-2">
          {DIRECTORS.map((d) => (
            <li key={d.name} className="flex items-center gap-4 rounded-lg border border-line bg-white p-4 shadow-xs">
              <div className="flex flex-col items-center gap-1">
                <div aria-hidden className="flex size-20 items-center justify-center rounded-full bg-brand-50 font-display text-h3 text-primary">
                  {d.initials}
                </div>
                <span className="text-caption text-slate">Placeholder photo</span>
              </div>
              <div>
                <p className="font-semibold text-ink">{d.name}</p>
                <p className="text-ui-sm text-slate">{d.role}, {org.name}</p>
                <p className="mt-1 text-caption text-slate">Bio coming soon.</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3"><MoreLink href="/team">Meet the team</MoreLink></p>
      </Section>

      <Section id="reviews" title="What clients say">
        <p className="rounded-lg border border-dashed border-line bg-canvas-alt p-6 text-ui text-slate">Reviews coming soon.</p>
      </Section>

      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-10 sm:grid-cols-2 sm:px-6">
        <section aria-labelledby="calc" className="rounded-lg border border-line bg-white p-6 shadow-xs">
          <h2 id="calc" className="font-display text-h4 text-ink">Plan your budget</h2>
          <p className="mt-2 text-ui text-slate">EMI, stamp duty and rent versus buy calculators for Mumbai.</p>
          <Link href="/calculators" className="mt-4 inline-flex min-h-11 items-center rounded-md border border-line px-4 text-ui font-semibold text-ink hover:border-primary hover:text-primary">
            Open calculators
          </Link>
        </section>
        <section aria-labelledby="blog" className="rounded-lg border border-line bg-white p-6 shadow-xs">
          <h2 id="blog" className="font-display text-h4 text-ink">Guides and news</h2>
          <p className="mt-2 text-ui text-slate">Area guides and buying and renting tips are on the way.</p>
          <Link href="/blog" className="mt-4 inline-flex min-h-11 items-center rounded-md border border-line px-4 text-ui font-semibold text-ink hover:border-primary hover:text-primary">
            Visit the blog
          </Link>
        </section>
      </div>

      <section aria-labelledby="contact" className="bg-brand-50">
        <div className="mx-auto flex max-w-7xl flex-col items-start gap-4 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 id="contact" className="font-display text-h3 text-ink">Looking for something specific?</h2>
            <p className="mt-1 text-ui text-slate">Tell us what you need and we will shortlist options for you.{org.address ? ` Office: ${org.address}.` : ''}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {wa ? (
              <a href={wa} className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-ui font-semibold text-white hover:bg-primary-hover" rel="noopener">
                WhatsApp us
              </a>
            ) : null}
            <Link href="/contact" className="inline-flex min-h-11 items-center rounded-md border border-line bg-white px-5 text-ui font-semibold text-ink hover:border-primary">
              Contact us
            </Link>
            <Link href="/sell-or-rent-your-property" className="inline-flex min-h-11 items-center rounded-md border border-line bg-white px-5 text-ui font-semibold text-ink hover:border-primary">
              List your property
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
