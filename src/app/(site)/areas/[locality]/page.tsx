import type { Metadata } from 'next';
import type * as React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BandsTable } from '@/components/site/content/bands-table';
import { LinkChips } from '@/components/site/content/chips';
import { FaqList } from '@/components/site/content/faq-list';
import { ContentPage, Section } from '@/components/site/content/page-shell';
import { ListingGrid } from '@/components/site/listing-card';
import { formatDate } from '@/lib/format';
import { areaGuide, areaSlugs } from '@/modules/site/content-queries';
import { faqJsonLd, type JsonLdObject } from '@/modules/site/seo';
import { pathFor } from '@/modules/site/taxonomy';
import { siteUrl } from '@/modules/site/urls';

export async function generateStaticParams() {
  return (await areaSlugs()).map((locality) => ({ locality }));
}

export async function generateMetadata(props: PageProps<'/areas/[locality]'>): Promise<Metadata> {
  const { locality } = await props.params;
  const g = await areaGuide(locality);
  if (!g) return {};
  const place = g.parentName ? `${g.name}, ${g.parentName}` : g.name;
  return {
    title: g.seo.title || `${place} area guide: rents, prices and metro`,
    description: g.seo.description || g.intro?.slice(0, 155) || `Living in ${place}: live rents and prices by BHK, connectivity, buildings and homes available now.`,
    alternates: { canonical: siteUrl(`/areas/${g.slug}`) },
  };
}

export default async function AreaPage(props: PageProps<'/areas/[locality]'>) {
  const { locality } = await props.params;
  const g = await areaGuide(locality);
  if (!g) notFound();

  const place = g.parentName ? `${g.name}, ${g.parentName}` : g.name;
  const crumbs = [
    { name: 'Home', path: '/' },
    { name: 'Areas', path: '/areas' },
    ...(g.parentSlug && g.parentName ? [{ name: g.parentName, path: `/areas/${g.parentSlug}` }] : []),
    { name: g.name, path: `/areas/${g.slug}` },
  ];
  const rentHref = pathFor({ purpose: 'rent', commercialMode: null, locality: g.slug, type: null, bhk: null, feature: null, budget: null });
  const buyHref = pathFor({ purpose: 'buy', commercialMode: null, locality: g.slug, type: null, bhk: null, feature: null, budget: null });
  const commHref = pathFor({ purpose: 'commercial', commercialMode: null, locality: g.slug, type: null, bhk: null, feature: null, budget: null });

  const placeLd: JsonLdObject = {
    '@context': 'https://schema.org',
    '@type': 'Place',
    name: place,
    url: siteUrl(`/areas/${g.slug}`),
    ...(g.lat != null && g.lng != null ? { geo: { '@type': 'GeoCoordinates', latitude: g.lat, longitude: g.lng } } : {}),
    ...(g.parentName ? { containedInPlace: { '@type': 'Place', name: g.parentName } } : { containedInPlace: { '@type': 'City', name: 'Mumbai' } }),
  };

  const toc = [
    { id: 'homes', label: 'Homes available' },
    { id: 'prices', label: 'Rents and prices' },
    ...g.sections.map((s) => ({ id: s.key, label: s.heading })),
    ...(g.buildings.length ? [{ id: 'buildings', label: 'Buildings' }] : []),
    ...(g.faqs.length ? [{ id: 'faqs', label: 'Questions' }] : []),
  ];

  return (
    <ContentPage
      crumbs={crumbs}
      eyebrow="Area guide"
      title={place}
      intro={
        <>
          {g.intro ? <p>{g.intro}</p> : null}
          <p className="mt-2 text-ui-sm">
            {g.lastReviewedAt ? <>Guide reviewed {formatDate(g.lastReviewedAt)}. </> : null}
            Counts and prices update with our live listings.
          </p>
        </>
      }
      jsonLd={[placeLd, ...(g.faqs.length ? [faqJsonLd(g.faqs)] : [])]}
      wide
      tone="navy"
      heroExtra={
        <div className="grid max-w-xl grid-cols-3 gap-3" data-testid="area-counts">
          {[
            { href: rentHref, n: g.counts.rent, label: 'for rent', id: 'area-rent-count' },
            { href: buyHref, n: g.counts.buy, label: 'for sale', id: 'area-buy-count' },
            { href: commHref, n: g.counts.commercial, label: 'commercial', id: undefined },
          ].map((c) => (
            <Link key={c.label} href={c.href} className="group rounded-2xl bg-white/8 p-4 ring-1 ring-white/15 backdrop-blur transition-colors hover:bg-white hover:text-navy [&]:no-underline" data-testid={c.id}>
              <span className="sr-only">{c.n}</span>
              <span className="count block font-display text-h1 font-bold" style={{ '--to': c.n } as React.CSSProperties} aria-hidden />
              <span className="text-ui-sm text-white/70 group-hover:text-slate">{c.label}</span>
            </Link>
          ))}
        </div>
      }
      aside={
        <div className="space-y-4">
          <nav aria-label="On this page" className="rounded-3xl bg-ivory p-6 ring-1 ring-sand-line">
            <p className="eyebrow text-slate">On this page</p>
            <ol className="mt-3 text-ui">
              {toc.map((t, i) => (
                <li key={t.id}>
                  <a href={`#${t.id}`} className="group flex items-center gap-3 rounded-xl px-2 py-2 text-ink/80 transition-colors hover:bg-white hover:text-ink">
                    <span className="w-5 text-caption text-slate tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                    <span className="transition-transform duration-200 group-hover:translate-x-0.5">{t.label}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="relative overflow-hidden rounded-3xl bg-navy p-6 text-white">
            <div aria-hidden className="absolute -right-16 -top-16 size-48 rounded-full bg-crimson-600/30 blur-2xl" />
            <p className="relative font-display text-h3 font-bold">Looking in {g.name}?</p>
            <p className="relative mt-2 text-ui text-white/70">Tell us what you need and an agent who works this area will call you.</p>
            <Link href="/contact" className="press relative mt-5 inline-flex min-h-11 items-center rounded-full bg-white px-5 text-ui font-bold text-navy hover:bg-sand">Talk to us</Link>
          </div>
        </div>
      }
    >
      <Section id="homes" title={`Homes in ${g.name} now`}>
        {g.subAreas.length ? (
          <div>
            <p className="eyebrow mb-3 text-slate">Pockets within {g.name}</p>
            <LinkChips label={`Areas within ${g.name}`} items={g.subAreas.map((s) => ({ href: `/areas/${s.slug}`, label: s.name, count: s.count }))} />
          </div>
        ) : null}
        {g.rentals.length ? (
          <div className="pt-4">
            <h3 className="mb-4 font-display text-h3 font-bold text-ink">Latest rentals</h3>
            <ListingGrid listings={g.rentals} />
            <Link href={rentHref} className="group mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-sand-line px-5 text-ui font-semibold text-ink! no-underline transition-colors hover:border-navy hover:bg-navy hover:text-white!">See all {g.counts.rent} rentals in {g.name}</Link>
          </div>
        ) : null}
        {g.sales.length ? (
          <div className="pt-4">
            <h3 className="mb-4 font-display text-h3 font-bold text-ink">Homes for sale</h3>
            <ListingGrid listings={g.sales} />
            <Link href={buyHref} className="group mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-sand-line px-5 text-ui font-semibold text-ink! no-underline transition-colors hover:border-navy hover:bg-navy hover:text-white!">See all {g.counts.buy} homes for sale in {g.name}</Link>
          </div>
        ) : null}
      </Section>

      <Section id="prices" title={`Rents and prices in ${g.name}`} note="Ranges from homes we have on the market, not a market survey.">
        <h3 className="eyebrow text-slate">Monthly rent</h3>
        <BandsTable bands={g.rentBands} kind="rent" asOf={g.computedAt} caption={`Rent by BHK in ${g.name}`} />
        <h3 className="eyebrow pt-6 text-slate">Sale price</h3>
        <BandsTable bands={g.saleBands} kind="sale" asOf={g.computedAt} caption={`Sale price by BHK in ${g.name}`} />
      </Section>

      {g.sections.map((s) => (
        <Section key={s.key} id={s.key} title={s.heading} note={s.toVerify ? 'Being verified by our team.' : undefined}>
          {s.paragraphs.map((p) => <p key={p}>{p}</p>)}
          {s.bullets?.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">{s.bullets.map((b) => <li key={b} className="flex gap-3 rounded-2xl bg-ivory p-4 text-ui ring-1 ring-sand-line"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-crimson-600" />{b}</li>)}</ul>
          ) : null}
        </Section>
      ))}

      {g.buildings.length ? (
        <Section id="buildings" title={`Buildings in ${g.name}`}>
          <LinkChips label={`Buildings in ${g.name}`} items={g.buildings.map((b) => ({ href: `/buildings/${b.slug}`, label: b.name, count: b.listings || undefined }))} />
        </Section>
      ) : null}

      {g.faqs.length ? (
        <Section id="faqs" title={`${g.name}: questions people ask`}>
          <FaqList faqs={g.faqs} />
        </Section>
      ) : null}

      {g.neighbours.length ? (
        <Section title="Nearby areas">
          <LinkChips label="Nearby areas" items={g.neighbours.map((n) => ({ href: `/areas/${n.slug}`, label: `${n.name} (${n.km} km)` }))} />
        </Section>
      ) : null}

      {g.lat != null && g.lng != null ? (
        <p className="pt-4 text-ui-sm">
          <a className="text-brand-600 underline" href={`https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lng}#map=15/${g.lat}/${g.lng}`} rel="noopener" target="_blank">Open {g.name} on the map</a>
        </p>
      ) : null}
    </ContentPage>
  );
}
