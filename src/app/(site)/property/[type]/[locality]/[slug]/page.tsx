// Public listing detail. Fully static per URL: prebuilt for every published listing, revalidated by
// the listing's cache tags when an agent edits it. Params are awaited outside Suspense so a stale slug
// gets a real 308 and an unpublished code gets a real 404.
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Breadcrumbs } from '@/components/site/breadcrumbs';
import { JsonLd } from '@/components/site/json-ld';
import { ListingCard } from '@/components/site/listing-card';
import { buildFaq, isRental, LISTING_TYPE_LABEL } from '@/components/site/listing/facts';
import { Gallery } from '@/components/site/listing/gallery';
import { LazyCalculators } from '@/components/site/listing/lazy-calculators';
import { MapNearby } from '@/components/site/listing/map-nearby';
import {
  AgentCard,
  Amenities,
  BuildingInfo,
  ContactActions,
  Description,
  FactsGrid,
  FaqBlock,
  H2,
  PriceBlock,
  ProjectRera,
  StatusBanner,
  TrustLine,
} from '@/components/site/listing/sections';
import { ShareSave } from '@/components/site/listing/share-save';
import type { PublicListing } from '@/components/site/listing/types';
import { VisitEnquiry } from '@/components/site/listing/visit-enquiry';
import { getPublicListing, INDEXABLE_STATUSES, publishedListingParams, similarListings } from '@/modules/site/listing-queries';
import { getSiteOrg } from '@/modules/site/org';
import { breadcrumbJsonLd, faqJsonLd, listingJsonLd, type Crumb } from '@/modules/site/seo';
import type { CardListing } from '@/modules/site/types';
import { areaPath, codeFromSlug, siteUrl } from '@/modules/site/urls';

type Props = PageProps<'/property/[type]/[locality]/[slug]'>;

export async function generateStaticParams() {
  const params = await publishedListingParams();
  // Next needs at least one entry to prerender; an empty catalogue still builds.
  return params.length ? params : [{ type: 'flat', locality: 'none', slug: 'none-pp-r-0' }];
}

async function load(params: Props['params']): Promise<PublicListing> {
  const { type, locality, slug } = await params;
  const code = codeFromSlug(slug);
  const l = code ? await getPublicListing(code) : null;
  if (!l) notFound();
  if (l.path !== `/property/${type}/${locality}/${slug}`) permanentRedirect(l.path);
  return l;
}

function toCard(l: PublicListing): CardListing {
  const rental = isRental(l);
  return {
    id: l.id,
    code: l.code,
    href: l.path,
    title: l.title,
    listingType: l.listingType,
    segment: l.segment,
    propertyType: l.propertyType,
    status: l.status,
    bhk: l.bhk,
    carpetSqft: l.carpetSqft,
    pricePaise: l.pricePaise,
    rentPaiseMonthly: l.rentPaiseMonthly,
    depositPaise: l.depositPaise,
    pricePerSqftPaise: rental ? null : l.pricePerSqftPaise,
    displayPriceRule: l.displayPriceRule,
    priceQualifier: l.priceQualifier,
    furnishing: l.furnishing,
    localityName: l.locality.name,
    localitySlug: l.locality.slug,
    buildingName: l.building?.name ?? null,
    lat: l.lat,
    lng: l.lng,
    image: l.photos[0] ?? null,
    photoCount: l.photos.length,
    hasVideo: Boolean(l.videoUrl),
    hasFloorPlan: l.floorPlans.length > 0,
    isNew: false,
    priceReducedPaise: null,
    verified: Boolean(l.verifiedAt),
    exclusive: l.exclusive,
    featured: false,
    publishedAt: l.publishedAt,
  };
}

function summary(l: PublicListing): string {
  const base = l.headline ?? l.description ?? l.title;
  const clean = base.replace(/\s+/g, ' ').trim();
  return clean.length > 155 ? `${clean.slice(0, 152).replace(/\s\S*$/, '')}...` : clean;
}

function crumbsFor(l: PublicListing): Crumb[] {
  const rental = isRental(l);
  return [
    { name: 'Home', path: '/' },
    { name: rental ? 'Rent' : 'Buy', path: rental ? '/rent' : '/buy' },
    { name: l.locality.name, path: areaPath(l.locality.slug) },
    { name: l.code, path: l.path },
  ];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const l = await load(params);
  const title = `${l.title} | ${l.code}`;
  const description = summary(l);
  return {
    title,
    description,
    alternates: { canonical: siteUrl(l.path) },
    robots: INDEXABLE_STATUSES.has(l.status) ? undefined : { index: false, follow: true },
    openGraph: {
      type: 'website',
      title,
      description,
      url: siteUrl(l.path),
      images: l.photos[0] ? [{ url: siteUrl(l.photos[0].src), width: l.photos[0].width, height: l.photos[0].height, alt: l.photos[0].alt }] : undefined,
    },
  };
}

export default async function ListingPage({ params }: Props) {
  const l = await load(params);
  const [org, similar] = await Promise.all([getSiteOrg(), similarListings(l.id, 6)]);
  const faqs = buildFaq(l);
  const crumbs = crumbsFor(l);
  const url = siteUrl(l.path);
  const rental = isRental(l);
  const saleRupees = !rental && l.pricePaise && l.displayPriceRule === 'show' ? Math.round(l.pricePaise / 100) : null;
  const jsonLd = [
    listingJsonLd(toCard(l), {
      description: summary(l),
      images: l.photos.slice(0, 8).map((p) => p.src),
      about: {
        ...(l.bathrooms ? { numberOfBathroomsTotal: l.bathrooms } : {}),
        ...(l.amenities.length ? { amenityFeature: l.amenities.map((a) => ({ '@type': 'LocationFeatureSpecification', name: a.name, value: true })) } : {}),
        ...(l.petPolicy ? { petsAllowed: l.petPolicy === 'allowed' } : {}),
      },
    }),
    breadcrumbJsonLd(crumbs),
    faqJsonLd(faqs),
  ];

  return (
    <div className="pb-24 lg:pb-0">
      <JsonLd data={jsonLd} />
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <Breadcrumbs crumbs={crumbs} />
        <StatusBanner l={l} />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-8">
            <Gallery title={l.title} photos={l.photos} floorPlans={l.floorPlans} videoUrl={l.videoUrl} tourUrl={l.tourUrl} hasMap={l.lat !== null && l.lng !== null} />
            <header className="space-y-3">
              <p className="text-ui-sm font-semibold uppercase tracking-wide text-primary">
                {LISTING_TYPE_LABEL[l.listingType] ?? 'Listing'} · {l.code}
                {l.exclusive ? ' · Exclusive' : ''}
              </p>
              <h1 className="font-display text-h1 font-bold text-ink">{l.title}</h1>
              <p className="text-body text-slate">{[l.building?.name, l.locality.name, 'Mumbai'].filter(Boolean).join(', ')}</p>
              <PriceBlock l={l} />
              <TrustLine l={l} />
              <ShareSave code={l.code} title={l.title} url={url} />
            </header>
            <FactsGrid l={l} />
            <Description l={l} />
            <Amenities l={l} />
            <BuildingInfo l={l} />
            <ProjectRera l={l} />
            {l.lat !== null && l.lng !== null && <MapNearby lat={l.lat} lng={l.lng} place={l.locality.name} />}
            {saleRupees && (
              <section aria-labelledby="calc-h" className="space-y-3">
                <H2 id="calc-h">Plan your purchase</H2>
                <LazyCalculators priceRupees={saleRupees} />
                <p className="text-caption text-slate">Estimates only. Your bank and the registration office confirm the final figures.</p>
              </section>
            )}
            <FaqBlock faqs={faqs} />
          </div>

          <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:self-start" aria-label="Contact">
            <div id="visit" className="scroll-mt-20 space-y-4 rounded-lg border border-line bg-white p-5 shadow-sm">
              <AgentCard l={l} orgName={org.name} />
              <div className="hidden lg:block">
                <ContactActions code={l.code} />
              </div>
              <VisitEnquiry code={l.code} title={l.title} pageUrl={url} />
            </div>
          </aside>
        </div>

        {similar.length > 0 && (
          <section aria-labelledby="similar-h" className="space-y-4 pt-4">
            <H2 id="similar-h">Similar {rental ? 'homes for rent' : 'homes for sale'} near {l.locality.name}</H2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {similar.map((s) => (
                <ListingCard key={s.id} listing={s} />
              ))}
            </div>
          </section>
        )}
      </div>
      <ContactActions code={l.code} sticky />
    </div>
  );
}
