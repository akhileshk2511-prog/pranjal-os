// Public URL builders shared by every site lane. Never build public URLs by hand.
import type { PropertyTypeEnum } from './taxonomy';

/** Singular URL segment per property type, for /property/{type}/{locality}/{slug}. */
const TYPE_SEGMENT: Record<PropertyTypeEnum, string> = {
  apartment: 'flat', villa: 'villa', row_house: 'row-house', penthouse: 'penthouse', studio: 'studio',
  pg_coliving: 'pg', office: 'office', shop: 'shop', showroom: 'showroom', warehouse: 'warehouse',
  land: 'plot', building: 'building',
};

export function propertyTypeSegment(t: string): string {
  return TYPE_SEGMENT[t as PropertyTypeEnum] ?? 'property';
}

/** Listing detail path. The slug already ends with the lower-case short code (e.g. ...-pp-r-1042). */
export function listingPath(l: { propertyType: string; localitySlug: string; slug: string }): string {
  return `/property/${propertyTypeSegment(l.propertyType)}/${l.localitySlug}/${l.slug}`;
}

/** Short code from the last path segment, e.g. "2-bhk-flat-...-pp-r-1042" gives "PP-R-1042". */
export function codeFromSlug(slugWithCode: string): string | null {
  const m = /(pp-[a-z]-\d+)$/i.exec(slugWithCode);
  return m ? m[1]!.toUpperCase() : null;
}

export function siteUrl(path = '/'): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export const areaPath = (slug: string): string => `/areas/${slug}`;
export const buildingPath = (slug: string): string => `/buildings/${slug}`;
export const projectPath = (slug: string): string => `/projects/${slug}`;
export const ogListingPath = (code: string): string => `/api/og/listing/${code}`;

/** WhatsApp click-through. S2 implements /api/wa/[code] (logs the click as a lead event, then redirects). */
export const whatsappListingPath = (code: string): string => `/api/wa/${code}`;
