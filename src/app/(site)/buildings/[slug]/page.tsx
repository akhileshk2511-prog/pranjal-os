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
      aside={
        <div className="space-y-4">
          <div className="rounded-2xl border border-line p-5">
            <p className="font-display text-h3 font-bold tabular-nums text-ink" data-testid="building-count">{b.liveListings}</p>
            <p className="text-ui-sm text-slate">homes available now</p>
            {b.lat != null && b.lng != null ? (
              <a className="mt-3 inline-block text-ui-sm font-semibold text-brand-600 underline" href={`https://www.openstreetmap.org/?mlat=${b.lat}&mlon=${b.lng}#map=17/${b.lat}/${b.lng}`} target="_blank" rel="noopener">Open on the map</a>
            ) : null}
          </div>
          <div className="rounded-2xl bg-brand-50 p-5">
            <p className="font-semibold text-ink">Own a flat in {b.name}?</p>
            <p className="mt-1 text-ui-sm text-slate">We can help you rent it out or sell it.</p>
            <Link href="/sell-or-rent-your-property" className="mt-3 inline-flex h-11 items-center rounded-xl bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700">List your property</Link>
          </div>
        </div>
      }
    >
      <Section id="homes" title={`Homes available in ${b.name}`}>
        {b.listings.length ? <ListingGrid listings={b.listings} /> : <p className="text-slate">Nothing listed here right now. Tell us what you need and we will call when something comes up.</p>}
      </Section>
      <Section id="prices" title="Rents and prices" note="Ranges from homes we have on the market in this building, not a market survey.">
        <h3 className="font-semibold text-ink">Monthly rent</h3>
        <BandsTable bands={b.rentBands} kind="rent" asOf={b.computedAt} caption={`Rent by BHK in ${b.name}`} />
        <h3 className="pt-4 font-semibold text-ink">Sale price</h3>
        <BandsTable bands={b.saleBands} kind="sale" asOf={b.computedAt} caption={`Sale price by BHK in ${b.name}`} />
      </Section>
      <Section id="facts" title="Building facts" note="From our records. Items marked [to verify] are being checked with the society.">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k} className="border-b border-line pb-2">
              <dt className="text-ui-sm text-slate">{k}</dt>
              <dd className="font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </Section>
      {b.amenities.length ? (
        <Section id="amenities" title="Amenities">
          <ul className="flex flex-wrap gap-2">
            {b.amenities.map((a) => <li key={a} className="rounded-full border border-line px-3 py-1 text-ui-sm text-ink">{a}</li>)}
          </ul>
        </Section>
      ) : null}
      <p className="pt-4 text-ui-sm"><Link className="text-brand-600 underline" href={`/areas/${b.localitySlug}`}>Read the {b.localityName} area guide</Link></p>
    </ContentPage>
  );
}
