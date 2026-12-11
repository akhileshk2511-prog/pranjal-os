// Serialisable shapes for the public listing detail page (safe for client islands).
import type { CardImage } from '@/modules/site/types';

export interface PublicPhoto extends CardImage {
  roomTag: string | null;
  caption: string | null;
}

export interface PublicListing {
  id: string;
  code: string;
  slug: string;
  path: string;
  title: string;
  headline: string | null;
  description: string | null;
  highlights: string[];
  listingType: string;
  status: string;
  segment: 'residential' | 'commercial';
  propertyType: string;
  bhk: number | null;
  bathrooms: number | null;
  balconies: number | null;
  carpetSqft: number | null;
  builtUpSqft: number | null;
  superBuiltUpSqft: number | null;
  pricePaise: number | null;
  rentPaiseMonthly: number | null;
  depositPaise: number | null;
  maintenanceIncluded: boolean | null;
  maintenancePaiseMonthly: number | null;
  propertyTaxPaiseYearly: number | null;
  priceQualifier: string;
  pricePerSqftPaise: number | null;
  displayPriceRule: 'show' | 'on_request' | 'range';
  previousPricePaise: number | null;
  availableFrom: string | null;
  /** availableFrom is today or earlier, as of the last cache fill. */
  availableNow: boolean;
  lockInMonths: number | null;
  preferredTenants: string[];
  petPolicy: string | null;
  furnishing: string | null;
  furnishingItems: number;
  floorNumber: number | null;
  totalFloors: number | null;
  facing: string | null;
  view: string | null;
  coveredParking: number;
  openParking: number;
  ageYears: number | null;
  ocStatus: string;
  ccStatus: string;
  workstations: number | null;
  cabins: number | null;
  powerLoadKw: number | null;
  exclusive: boolean;
  verifiedAt: string | null;
  lastVisitedAt: string | null;
  publishedAt: string | null;
  updatedAt: string;
  /** Rounded to about 100 m so the exact unit is never exposed. */
  lat: number | null;
  lng: number | null;
  locality: { id: string; name: string; slug: string };
  building: {
    name: string;
    slug: string;
    isPublished: boolean;
    yearBuilt: number | null;
    totalFloors: number | null;
    ocStatus: string;
    landmark: string | null;
    description: string | null;
  } | null;
  project: { name: string; slug: string; reraNumbers: string[]; reraCheckedAt: string | null; possessionDate: string | null; status: string; isPublished: boolean } | null;
  amenities: { key: string; name: string }[];
  photos: PublicPhoto[];
  floorPlans: PublicPhoto[];
  videoUrl: string | null;
  tourUrl: string | null;
  reelUrl: string | null;
  agent: { name: string; title: string | null; avatarUrl: string | null; languages: string[] } | null;
}
