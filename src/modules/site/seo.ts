// JSON-LD builders shared by every public page. Plain objects; render with <JsonLd data={...} />.
import type { SiteOrg } from './org';
import type { CardListing } from './types';
import { siteUrl } from './urls';

export type JsonLdObject = Record<string, unknown>;

export interface Crumb {
  name: string;
  path: string;
}

export function breadcrumbJsonLd(crumbs: Crumb[]): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: siteUrl(c.path) })),
  };
}

const DAY_KEYS: Record<string, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
};

/** RealEstateAgent + LocalBusiness for the office. Only facts held in the org record. */
export function organisationJsonLd(org: SiteOrg): JsonLdObject {
  const hours = Object.entries(org.workingHours)
    .filter((e): e is [string, [string, string]] => Array.isArray(e[1]))
    .map(([d, [opens, closes]]) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAY_KEYS[d] ?? d, opens, closes }));
  const out: JsonLdObject = {
    '@context': 'https://schema.org',
    '@type': ['RealEstateAgent', 'LocalBusiness'],
    '@id': siteUrl('/#organisation'),
    name: org.name,
    url: siteUrl('/'),
    logo: siteUrl('/brand/PranjalProperties_logo_full.png'),
    image: siteUrl('/brand/PranjalProperties_logo_full.png'),
    areaServed: ['Andheri West', 'Lokhandwala', 'Oshiwara', 'Versova', 'Juhu', 'Jogeshwari West', 'Goregaon West'].map((name) => ({ '@type': 'Place', name })),
  };
  if (org.address) {
    out.address = {
      '@type': 'PostalAddress',
      streetAddress: org.address.replace(/,?\s*Mumbai\s*\d{6}$/i, ''),
      addressLocality: 'Mumbai',
      addressRegion: 'Maharashtra',
      postalCode: /\b(\d{6})\b/.exec(org.address)?.[1],
      addressCountry: 'IN',
    };
  }
  if (org.lat !== null && org.lng !== null) out.geo = { '@type': 'GeoCoordinates', latitude: org.lat, longitude: org.lng };
  if (org.phone) out.telephone = org.phone;
  if (org.email) out.email = org.email;
  if (hours.length) out.openingHoursSpecification = hours;
  if (org.established) out.foundingDate = String(org.established);
  if (org.maharera) {
    out.identifier = { '@type': 'PropertyValue', propertyID: 'MahaRERA agent registration', value: org.maharera.number };
  }
  return out;
}

export function websiteJsonLd(org: SiteOrg): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: org.name,
    url: siteUrl('/'),
    publisher: { '@id': siteUrl('/#organisation') },
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: siteUrl('/api/search?purpose=rent&q={search_term_string}') },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function itemListJsonLd(items: { href: string; name: string }[], name?: string): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    ...(name ? { name } : {}),
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, url: siteUrl(it.href), name: it.name })),
  };
}

export function faqJsonLd(faqs: { q: string; a: string }[]): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}

const ACCOMMODATION: Record<string, string> = {
  apartment: 'Apartment', penthouse: 'Apartment', studio: 'Apartment', villa: 'House', row_house: 'House',
  pg_coliving: 'Accommodation', office: 'Place', shop: 'Place', showroom: 'Place', warehouse: 'Place', land: 'Place', building: 'Place',
};

/**
 * RealEstateListing + Offer for a listing. Lane S2 extends it on the detail page (amenities, bathrooms,
 * images, agent) by passing `extra`, which is merged into the `about` entity.
 */
export function listingJsonLd(l: CardListing, extra: { description?: string; images?: string[]; about?: JsonLdObject } = {}): JsonLdObject {
  const isRent = l.listingType === 'rent' || l.listingType === 'lease';
  const price = isRent ? l.rentPaiseMonthly : l.pricePaise;
  const offer: JsonLdObject = {
    '@type': 'Offer',
    priceCurrency: 'INR',
    businessFunction: isRent ? 'http://purl.org/goodrelations/v1#LeaseOut' : 'http://purl.org/goodrelations/v1#Sell',
    availability: l.status === 'available' ? 'https://schema.org/InStock' : 'https://schema.org/LimitedAvailability',
    url: siteUrl(l.href),
  };
  if (price !== null && l.displayPriceRule === 'show') {
    offer.price = Math.round(price / 100);
    if (isRent) offer.priceSpecification = { '@type': 'UnitPriceSpecification', price: Math.round(price / 100), priceCurrency: 'INR', unitCode: 'MON' };
  }
  const about: JsonLdObject = {
    '@type': ACCOMMODATION[l.propertyType] ?? 'Place',
    name: l.title,
    address: { '@type': 'PostalAddress', addressLocality: l.localityName, addressRegion: 'Maharashtra', addressCountry: 'IN' },
    ...(l.carpetSqft ? { floorSize: { '@type': 'QuantitativeValue', value: l.carpetSqft, unitCode: 'FTK' } } : {}),
    ...(l.bhk ? { numberOfRooms: l.bhk, numberOfBedrooms: Math.floor(l.bhk) } : {}),
    ...(l.lat !== null && l.lng !== null ? { geo: { '@type': 'GeoCoordinates', latitude: l.lat, longitude: l.lng } } : {}),
    ...extra.about,
  };
  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: l.title,
    url: siteUrl(l.href),
    ...(extra.description ? { description: extra.description } : {}),
    ...(l.publishedAt ? { datePosted: l.publishedAt } : {}),
    image: extra.images?.length ? extra.images.map((s) => siteUrl(s)) : l.image ? [siteUrl(l.image.src)] : undefined,
    offers: offer,
    about,
    provider: { '@id': siteUrl('/#organisation') },
  };
}

/** Escapes "<" so JSON-LD can never close the script tag. */
export function jsonLdString(data: JsonLdObject | JsonLdObject[]): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
