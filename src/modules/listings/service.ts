// Pure listing domain logic (no IO). Unit tested in tests/unit/listings.test.ts.
import { formatBhk } from '@/lib/format';
import {
  COMMERCIAL_TYPES, PROPERTY_TYPE_LABEL, isRental, type ListingType, type PropertyType, type Segment,
} from './constants';

/** Default loading factors used in Mumbai: built-up is about 20 percent over carpet, super built-up about 30 percent over built-up. */
export const DEFAULT_LOADING = { builtUpOverCarpet: 0.2, superOverBuiltUp: 0.3 } as const;
export interface Loading {
  builtUpOverCarpet: number;
  superOverBuiltUp: number;
}

const round = (n: number) => Math.round(n);

export interface Areas {
  carpet: number | null;
  builtUp: number | null;
  superBuiltUp: number | null;
}

/**
 * Fills in missing areas from the one(s) given using loading factors. Values the user typed are never changed.
 * Carpet is the source of truth when present (RERA basis).
 */
export function deriveAreas(input: Partial<Areas>, loading: Loading = DEFAULT_LOADING): Areas & { derived: (keyof Areas)[] } {
  const bu = 1 + loading.builtUpOverCarpet;
  const sb = 1 + loading.superOverBuiltUp;
  let carpet = input.carpet ?? null;
  let builtUp = input.builtUp ?? null;
  let superBuiltUp = input.superBuiltUp ?? null;
  const derived: (keyof Areas)[] = [];
  if (carpet == null) {
    if (builtUp != null) carpet = round(builtUp / bu);
    else if (superBuiltUp != null) carpet = round(superBuiltUp / sb / bu);
    if (carpet != null) derived.push('carpet');
  }
  if (builtUp == null && carpet != null) {
    builtUp = superBuiltUp != null && input.carpet == null ? round(superBuiltUp / sb) : round(carpet * bu);
    derived.push('builtUp');
  }
  if (superBuiltUp == null && builtUp != null) {
    superBuiltUp = round(builtUp * sb);
    derived.push('superBuiltUp');
  }
  return { carpet, builtUp, superBuiltUp, derived };
}

/** ₹ per sq ft of carpet, in paise. Sale price for sale listings, monthly rent for rentals. */
export function pricePerSqftPaise(args: { type: ListingType; pricePaise?: number | null; rentPaise?: number | null; carpetSqft?: number | null }): number | null {
  const amount = isRental(args.type) ? args.rentPaise : args.pricePaise;
  if (!amount || !args.carpetSqft || args.carpetSqft <= 0) return null;
  return Math.round(amount / args.carpetSqft);
}

export function segmentFor(type: PropertyType): Segment {
  return (COMMERCIAL_TYPES as readonly string[]).includes(type) ? 'commercial' : 'residential';
}

/** Short code letter: R rent, L lease, N new project, C commercial sale, S sale. */
export function codeLetter(type: ListingType, segment: Segment): 'R' | 'L' | 'N' | 'C' | 'S' {
  if (type === 'rent') return segment === 'commercial' ? 'L' : 'R';
  if (type === 'lease') return 'L';
  if (type === 'new_project') return 'N';
  if (segment === 'commercial') return 'C';
  return 'S';
}

export function formatCode(letter: string, n: number): string {
  return `PP-${letter}-${n}`;
}

export function parseCodeNumber(code: string): number | null {
  const m = /^PP-[A-Z]-(\d+)$/.exec(code);
  return m ? Number(m[1]) : null;
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

export function listingSlug(title: string, code: string): string {
  return `${slugify(title)}-${code.toLowerCase()}`;
}

const PURPOSE_PHRASE: Record<ListingType, string> = {
  rent: 'for Rent',
  lease: 'for Lease',
  resale: 'for Sale',
  new_project: 'in New Project',
  pre_leased: 'Pre-leased for Sale',
  redevelopment: 'in Redevelopment',
};

/**
 * Rule-based title: "2 BHK Flat for Rent in Lokhandwala, Andheri West".
 * Commercial: "850 sq ft Office for Lease in Veera Desai Road, Andheri West".
 */
export function generateTitle(args: {
  type: ListingType;
  propertyType: PropertyType;
  bhk?: number | null;
  carpetSqft?: number | null;
  furnishing?: string | null;
  microMarket?: string | null;
  parentArea?: string | null;
  building?: string | null;
}): string {
  const noun = PROPERTY_TYPE_LABEL[args.propertyType];
  const commercial = segmentFor(args.propertyType) === 'commercial';
  const sizePart = commercial || args.propertyType === 'land' || args.propertyType === 'building'
    ? args.carpetSqft ? `${new Intl.NumberFormat('en-IN').format(Math.round(args.carpetSqft))} sq ft` : ''
    : args.propertyType === 'studio' ? '' : args.bhk ? formatBhk(args.bhk) : '';
  const head = [sizePart, noun].filter(Boolean).join(' ');
  const place = [args.microMarket, args.parentArea && args.parentArea !== args.microMarket ? args.parentArea : null].filter(Boolean).join(', ');
  const where = place ? ` in ${place}` : '';
  return `${head} ${PURPOSE_PHRASE[args.type]}${where}`.replace(/\s+/g, ' ').trim();
}

export const READINESS_ITEMS = [
  { key: 'minPhotos', label: 'At least 6 photos' },
  { key: 'cover', label: 'Cover photo chosen' },
  { key: 'livingRoom', label: 'Living room photo' },
  { key: 'kitchen', label: 'Kitchen photo' },
  { key: 'bedroom', label: 'Bedroom photo' },
  { key: 'floorPlan', label: 'Floor plan' },
] as const;
export type ReadinessKey = (typeof READINESS_ITEMS)[number]['key'];

/** Photo readiness from media rows. Residential needs a bedroom shot, commercial does not. */
export function photoReadiness(
  media: { role: string; roomTag: string | null; isCover: boolean }[],
  segment: Segment,
): { items: Record<ReadinessKey, boolean>; ready: boolean } {
  const photos = media.filter((m) => m.role === 'photo');
  const items: Record<ReadinessKey, boolean> = {
    minPhotos: photos.length >= 6,
    cover: media.some((m) => m.isCover),
    livingRoom: photos.some((m) => m.roomTag === 'living'),
    kitchen: segment === 'commercial' ? true : photos.some((m) => m.roomTag === 'kitchen'),
    bedroom: segment === 'commercial' ? true : photos.some((m) => m.roomTag?.startsWith('bedroom') ?? false),
    floorPlan: media.some((m) => m.role === 'floor_plan' || m.roomTag === 'floor_plan'),
  };
  const ready = items.minPhotos && items.cover && items.livingRoom;
  return { items, ready };
}

/** ₹ amount entered as rupees (number or "1.25 cr") to paise. */
export function rupeesToPaise(rupees: number | null | undefined): number | null {
  return rupees == null || Number.isNaN(rupees) ? null : Math.round(rupees * 100);
}
