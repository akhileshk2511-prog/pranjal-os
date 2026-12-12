import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BandsTable } from '@/components/site/content/bands-table';
import { ContentPage, Section } from '@/components/site/content/page-shell';
import { ListingGrid } from '@/components/site/listing-card';
import { buildingIndex, buildingPage } from '@/modules/site/content-queries';
import type { JsonLdObject } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';

export async function generateStaticParams() {
  return (await buildingIndex()).map((b) => ({ slug: b.slug }));
}

export async function generateMetadata(props: PageProps<'/buildings/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const b = await buildingPage(slug);
  if (!b) return {};
  return {
    title: b.seo.title || `${b.name}, ${b.localityName}: flats for rent and sale`,
    description: b.seo.description || `${b.name} in ${b.localityName}: building facts, amenities, OC status and ${b.liveListings} homes available now.`,
    alternates: { canonical: siteUrl(`/buildings/${b.slug}`) },
  };
}

const OC_LABEL: Record<string, string> = { received: 'Received', partial: 'Part received', pending: 'Pending', not_applicable: 'Not applicable', unknown: '[to verify]' };

export default async function BuildingDetail(props: PageProps<'/buildings/[slug]'>) {
  const { slug } = await props.params;
  const b = await buildingPage(slug);
  if (!b) notFound();

  const ld: JsonLdObject = {
    '@context': 'https://schema.org',
    '@type': 'ApartmentComplex',
    name: b.name,
    url: siteUrl(`/buildings/${b.slug}`),
    ...(b.description ? { description: b.description } : {}),
    address: {
      '@type': 'PostalAddress',
      ...(b.address ? { streetAddress: b.address } : {}),
      addressLocality: b.localityName,
      addressRegion: 'Maharashtra',
      ...(b.pincode ? { postalCode: b.pincode } : {}),
      addressCountry: 'IN',
    },
    ...(b.lat != null && b.lng != null ? { geo: { '@type': 'GeoCoordinates', latitude: b.lat, longitude: b.lng } } : {}),
    ...(b.totalFloors ? { numberOfFloors: b.totalFloors } : {}),
    ...(b.unitsCount ? { numberOfAccommodationUnits: b.unitsCount } : {}),
    ...(b.amenities.length ? { amenityFeature: b.amenities.map((a) => ({ '@type': 'LocationFeatureSpecification', name: a, value: true })) } : {}),
    ...(b.liveListings ? { numberOfAvailableAccommodationUnits: b.liveListings } : {}),
  };

  const facts: [string, string][] = [
    ['Area', b.localityName],
    ['Address', b.address ?? '[to verify]'],
    ['Floors', b.totalFloors ? String(b.totalFloors) : '[to verify]'],
    ['Wings', b.wings?.length ? b.wings.join(', ') : '[to verify]'],
    ['Units', b.unitsCount ? String(b.unitsCount) : '[to verify]'],
    ['Year built', b.yearBuilt ? String(b.yearBuilt) : '[to verify]'],
    ['Developer', b.developerName ?? '[to verify]'],
    ['OC status', b.ocStatus ? (OC_LABEL[b.ocStatus] ?? b.ocStatus) : '[to verify]'],
    ['CC status', b.ccStatus ? (OC_LABEL[b.ccStatus] ?? b.ccStatus) : '[to verify]'],
    ['Society registered', b.societyRegistered == null ? '[to verify]' : b.societyRegistered ? 'Yes' : 'No'],
  ];

  return (
    <ContentPage
      crumbs={[
        { name: 'Home', path: '/' },
        { name: 'Buildings', path: '/buildings' },
        { name: b.localityName, path: `/areas/${b.localitySlug}` },
        { name: b.name, path: `/buildings/${b.slug}` },
      ]}
      eyebrow={`Building in ${b.localityName}`}
      title={b.name}
      intro={<p>{b.description ?? `Homes, facts and amenities for ${b.name}, ${b.localityName}.`}</p>}
      jsonLd={[ld]}
      wide
      tone="navy"
      aside={
        <div className="space-y-4">
          <div className="rounded-3xl bg-sand p-6">
            <p className="eyebrow text-slate">Live now</p>
            <p className="mt-2 font-display text-display font-extrabold tabular-nums text-ink" data-testid="building-count">{b.liveListings}</p>
            <p className="text-ui text-slate">homes available now</p>
            {b.lat != null && b.lng != null ? (
              <a className="mt-4 inline-flex min-h-11 items-center rounded-full bg-white px-5 text-ui font-semibold text-ink ring-1 ring-sand-line hover:bg-navy hover:text-white" href={`https://www.openstreetmap.org/?mlat=${b.lat}&mlon=${b.lng}#map=17/${b.lat}/${b.lng}`} target="_blank" rel="noopener">Open on the map</a>
            ) : null}
          </div>
          <div className="relative overflow-hidden rounded-3xl bg-navy p-6 text-white">
            <div aria-hidden className="absolute -right-16 -top-16 size-48 rounded-full bg-crimson-600/30 blur-2xl" />
            <p className="relative font-display text-h3 font-bold">Own a flat in {b.name}?</p>
            <p className="relative mt-2 text-ui text-white/70">We can help you rent it out or sell it.</p>
            <Link href="/sell-or-rent-your-property" className="press relative mt-5 inline-flex min-h-11 items-center rounded-full bg-white px-5 text-ui font-bold text-navy hover:bg-sand">List your property</Link>
          </div>
        </div>
      }
    >
      <Section id="homes" title={`Homes available in ${b.name}`}>
        {b.listings.length ? <ListingGrid listings={b.listings} /> : <p className="text-slate">Nothing listed here right now. Tell us what you need and we will call when something comes up.</p>}
      </Section>
      <Section id="prices" title="Rents and prices" note="Ranges from homes we have on the market in this building, not a market survey.">
        <h3 className="eyebrow text-slate">Monthly rent</h3>
        <BandsTable bands={b.rentBands} kind="rent" asOf={b.computedAt} caption={`Rent by BHK in ${b.name}`} />
        <h3 className="eyebrow pt-6 text-slate">Sale price</h3>
        <BandsTable bands={b.saleBands} kind="sale" asOf={b.computedAt} caption={`Sale price by BHK in ${b.name}`} />
      </Section>
      <Section id="facts" title="Building facts" note="From our records. Items marked [to verify] are being checked with the society.">
        <dl className="grid gap-3 sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-ivory p-4 ring-1 ring-sand-line">
              <dt className="eyebrow text-[0.6875rem] text-slate">{k}</dt>
              <dd className={`mt-1.5 font-display font-semibold ${v === '[to verify]' ? 'text-slate' : 'text-ink'}`}>{v}</dd>
            </div>
          ))}
        </dl>
      </Section>
      {b.amenities.length ? (
        <Section id="amenities" title="Amenities">
          <ul className="flex flex-wrap gap-2">
            {b.amenities.map((a) => <li key={a} className="rounded-full bg-sand px-4 py-2 text-ui font-semibold text-ink">{a}</li>)}
          </ul>
        </Section>
      ) : null}
      <p className="pt-6"><Link className="group inline-flex min-h-12 items-center gap-2 rounded-full border border-sand-line px-6 text-ui font-semibold text-ink transition-colors hover:border-navy hover:bg-navy hover:text-white" href={`/areas/${b.localitySlug}`}>Read the {b.localityName} area guide <span aria-hidden className="transition-transform group-hover:translate-x-1">→</span></Link></p>
    </ContentPage>
  );
}
