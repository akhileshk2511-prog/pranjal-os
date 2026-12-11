// SEO helpers (lane S1): JSON-LD builders, escaping and URL helpers.
import { describe, expect, it } from 'vitest';
import type { SiteOrg } from '@/modules/site/org';
import { breadcrumbJsonLd, faqJsonLd, itemListJsonLd, jsonLdString, listingJsonLd, organisationJsonLd, websiteJsonLd } from '@/modules/site/seo';
import type { CardListing } from '@/modules/site/types';
import { codeFromSlug, listingPath, siteUrl, whatsappListingPath } from '@/modules/site/urls';

const ORG: SiteOrg = {
  id: 'org', name: 'Pranjal Properties', legalName: null, address: 'Andheri West, Mumbai', lat: 19.13, lng: 72.83,
  maharera: { holder: 'Roshan Gupta', number: 'A51800000756' }, established: 2007, phone: null, whatsapp: null, email: null,
  workingHours: { mon: ['10:00', '19:00'], sun: null }, partners: ['Lodha'],
};

const CARD: CardListing = {
  id: 'l1', code: 'PP-R-1001', href: '/property/flat/lokhandwala/2-bhk-flat-for-rent-in-lokhandwala-pp-r-1001',
  title: '2 BHK Flat for Rent in Lokhandwala', listingType: 'rent', segment: 'residential', propertyType: 'apartment', status: 'available',
  bhk: 2, carpetSqft: 750, pricePaise: null, rentPaiseMonthly: 9_500_000, depositPaise: 50_000_000, pricePerSqftPaise: null,
  displayPriceRule: 'show', priceQualifier: 'fixed', furnishing: 'semi_furnished', localityName: 'Lokhandwala', localitySlug: 'lokhandwala',
  buildingName: null, lat: 19.14, lng: 72.82, image: null, photoCount: 0, hasVideo: false, hasFloorPlan: false, isNew: true,
  priceReducedPaise: null, verified: true, exclusive: false, featured: false, publishedAt: '2026-12-01T00:00:00.000Z',
};

describe('urls', () => {
  it('builds listing paths and reads codes from slugs', () => {
    expect(listingPath({ propertyType: 'apartment', localitySlug: 'lokhandwala', slug: 'x-pp-r-1001' })).toBe('/property/flat/lokhandwala/x-pp-r-1001');
    expect(codeFromSlug('2-bhk-flat-for-rent-in-lokhandwala-pp-r-1001')).toBe('PP-R-1001');
    expect(whatsappListingPath('PP-R-1001')).toBe('/api/wa/PP-R-1001');
    expect(siteUrl('/rent')).toMatch(/^https?:\/\/[^/]+\/rent$/);
  });
});

describe('JSON-LD', () => {
  it('organisation carries MahaRERA, founding date and geo', () => {
    const o = organisationJsonLd(ORG);
    expect(o['@type']).toEqual(expect.arrayContaining(['RealEstateAgent']));
    expect(JSON.stringify(o)).toContain('A51800000756');
    expect(o.foundingDate).toBe('2007');
  });
  it('website exposes a search action', () => {
    expect(JSON.stringify(websiteJsonLd(ORG))).toContain('SearchAction');
  });
  it('breadcrumbs and item lists are positioned from 1 with absolute URLs', () => {
    const b = breadcrumbJsonLd([{ name: 'Home', path: '/' }, { name: 'Rent', path: '/rent' }]);
    const items = b.itemListElement as { position: number; item: string }[];
    expect(items.map((i) => i.position)).toEqual([1, 2]);
    expect(items[1]!.item).toBe(siteUrl('/rent'));
    const list = itemListJsonLd([{ href: '/a', name: 'A' }]);
    expect(list.numberOfItems).toBe(1);
  });
  it('faq maps questions and answers', () => {
    expect(JSON.stringify(faqJsonLd([{ q: 'Q?', a: 'A.' }]))).toContain('"acceptedAnswer"');
  });
  it('listing offer is rupees per month for rentals and hidden when price is on request', () => {
    const l = listingJsonLd(CARD);
    const offer = l.offers as Record<string, unknown>;
    expect(offer.price).toBe(95_000);
    expect(offer.priceCurrency).toBe('INR');
    expect(String(offer.businessFunction)).toContain('LeaseOut');
    const hidden = listingJsonLd({ ...CARD, displayPriceRule: 'on_request' } as CardListing).offers as Record<string, unknown>;
    expect(hidden.price).toBeUndefined();
    expect((l.about as Record<string, unknown>)['@type']).toBe('Apartment');
  });
  it('lets the detail page extend the about entity', () => {
    const l = listingJsonLd(CARD, { about: { numberOfBathroomsTotal: 2 } });
    expect((l.about as Record<string, unknown>).numberOfBathroomsTotal).toBe(2);
  });
  it('escapes < so a script tag cannot be closed', () => {
    expect(jsonLdString({ name: '</script><script>alert(1)</script>' })).not.toContain('<');
  });
});
