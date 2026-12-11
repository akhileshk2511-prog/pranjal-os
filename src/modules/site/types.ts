// Plain serialisable shapes for public pages (safe to import from client components).

export interface CardImage {
  src: string;
  blur: string | null;
  width: number;
  height: number;
  alt: string;
  isActualPhoto: boolean;
}

export interface CardListing {
  id: string;
  code: string;
  href: string;
  title: string;
  listingType: string; // resale | rent | lease | new_project | pre_leased | redevelopment
  segment: 'residential' | 'commercial';
  propertyType: string;
  status: string;
  bhk: number | null;
  carpetSqft: number | null;
  pricePaise: number | null;
  rentPaiseMonthly: number | null;
  depositPaise: number | null;
  pricePerSqftPaise: number | null;
  displayPriceRule: 'show' | 'on_request' | 'range';
  priceQualifier: string;
  furnishing: string | null;
  localityName: string;
  localitySlug: string;
  buildingName: string | null;
  lat: number | null;
  lng: number | null;
  image: CardImage | null;
  photoCount: number;
  hasVideo: boolean;
  hasFloorPlan: boolean;
  isNew: boolean;
  priceReducedPaise: number | null;
  verified: boolean;
  exclusive: boolean;
  featured: boolean;
  publishedAt: string | null;
}

export interface LocalityCount {
  slug: string;
  name: string;
  count: number;
}

export interface SearchResult {
  total: number;
  items: CardListing[];
  bhkCounts: { bhk: number; count: number }[];
  localityCounts: LocalityCount[];
}
