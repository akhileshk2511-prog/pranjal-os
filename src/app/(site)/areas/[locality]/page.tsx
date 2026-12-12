import type { Metadata } from 'next';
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
      aside={
        <div className="space-y-4">
          <nav aria-label="On this page" className="rounded-2xl border border-line p-5">
            <p className="text-ui-sm font-semibold text-ink">On this page</p>
            <ol className="mt-1 text-ui-sm">
              {toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className="block py-1.5 text-slate hover:text-brand-600">{t.label}</a></li>)}
            </ol>
          </nav>
          <div className="rounded-2xl bg-brand-50 p-5">
            <p className="font-semibold text-ink">Looking in {g.name}?</p>
            <p className="mt-1 text-ui-sm text-slate">Tell us what you need and an agent who works this area will call you.</p>
            <Link href="/contact" className="mt-3 inline-flex h-11 items-center rounded-xl bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700">Talk to us</Link>
          </div>
        </div>
      }
    >
      <Section id="homes" title={`Homes in ${g.name} now`}>
        <div className="flex flex-wrap gap-3" data-testid="area-counts">
          <Link href={rentHref} className="rounded-xl border border-line px-4 py-3 hover:border-brand-600" data-testid="area-rent-count">
            <span className="block font-display text-h3 font-bold tabular-nums text-ink">{g.counts.rent}</span><span className="text-ui-sm text-slate">for rent</span>
          </Link>
          <Link href={buyHref} className="rounded-xl border border-line px-4 py-3 hover:border-brand-600" data-testid="area-buy-count">
            <span className="block font-display text-h3 font-bold tabular-nums text-ink">{g.counts.buy}</span><span className="text-ui-sm text-slate">for sale</span>
          </Link>
          <Link href={commHref} className="rounded-xl border border-line px-4 py-3 hover:border-brand-600">
            <span className="block font-display text-h3 font-bold tabular-nums text-ink">{g.counts.commercial}</span><span className="text-ui-sm text-slate">commercial</span>
          </Link>
        </div>
        {g.subAreas.length ? (
          <div className="pt-2">
            <p className="mb-2 text-ui-sm font-medium text-ink">Pockets within {g.name}</p>
            <LinkChips label={`Areas within ${g.name}`} items={g.subAreas.map((s) => ({ href: `/areas/${s.slug}`, label: s.name, count: s.count }))} />
          </div>
        ) : null}
        {g.rentals.length ? (
          <div className="pt-4">
            <h3 className="mb-3 font-display text-h4 font-bold text-ink">Latest rentals</h3>
            <ListingGrid listings={g.rentals} />
            <Link href={rentHref} className="mt-3 inline-block font-semibold text-brand-600 hover:underline">See all {g.counts.rent} rentals in {g.name}</Link>
          </div>
        ) : null}
        {g.sales.length ? (
          <div className="pt-4">
            <h3 className="mb-3 font-display text-h4 font-bold text-ink">Homes for sale</h3>
            <ListingGrid listings={g.sales} />
            <Link href={buyHref} className="mt-3 inline-block font-semibold text-brand-600 hover:underline">See all {g.counts.buy} homes for sale in {g.name}</Link>
          </div>
        ) : null}
      </Section>

      <Section id="prices" title={`Rents and prices in ${g.name}`} note="Ranges from homes we have on the market, not a market survey.">
        <h3 className="font-semibold text-ink">Monthly rent</h3>
        <BandsTable bands={g.rentBands} kind="rent" asOf={g.computedAt} caption={`Rent by BHK in ${g.name}`} />
        <h3 className="pt-4 font-semibold text-ink">Sale price</h3>
        <BandsTable bands={g.saleBands} kind="sale" asOf={g.computedAt} caption={`Sale price by BHK in ${g.name}`} />
      </Section>

      {g.sections.map((s) => (
        <Section key={s.key} id={s.key} title={s.heading} note={s.toVerify ? 'Being verified by our team.' : undefined}>
          {s.paragraphs.map((p) => <p key={p}>{p}</p>)}
          {s.bullets?.length ? (
            <ul className="list-disc space-y-1 pl-5">{s.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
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
