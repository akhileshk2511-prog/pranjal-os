// Row shapes returned by listing queries (serialisable, client-safe).
import type {
  CertStatus, DisplayPriceRule, Facing, Furnishing, ListingStatus, ListingType, PetPolicy, PriceQualifier,
  PropertyType, Segment, TenantProfile,
} from './constants';

export interface ListingRow {
  id: string;
  code: string;
  slug: string;
  title: string;
  listingType: ListingType;
  status: ListingStatus;
  propertyType: PropertyType;
  segment: Segment;
  bhk: number | null;
  carpetSqft: number | null;
  pricePaise: number | null;
  rentPaiseMonthly: number | null;
  depositPaise: number | null;
  pricePerSqftPaise: number | null;
  furnishing: Furnishing | null;
  floorNumber: number | null;
  microMarketId: string;
  microMarketName: string;
  microMarketSlug: string;
  buildingId: string | null;
  buildingName: string | null;
  agentUserId: string | null;
  agentName: string | null;
  isPublished: boolean;
  featured: boolean;
  exclusive: boolean;
  photoReady: boolean;
  photoCount: number;
  coverUrl: string | null;
  coverBlur: string | null;
  availableFrom: string | null;
  lat: number | null;
  lng: number | null;
  verifiedAt: string | null;
  updatedAt: string;
  createdAt: string;
  canEdit: boolean;
}

export interface ListingMediaItem {
  id: string; // listing_media id
  mediaId: string;
  role: string;
  roomTag: string | null;
  caption: string | null;
  position: number;
  isCover: boolean;
  url: string;
  thumbUrl: string;
  blur: string | null;
  width: number | null;
  height: number | null;
  processed: boolean;
}

export interface ListingDetail extends ListingRow {
  propertyId: string;
  description: string | null;
  highlights: string[];
  priceQualifier: PriceQualifier;
  maintenanceIncluded: boolean | null;
  brokerageTerms: string | null;
  brokeragePercent: number | null;
  brokerageMonths: number | null;
  lockInMonths: number | null;
  preferredTenants: TenantProfile[];
  petPolicy: PetPolicy | null;
  internalNotes: string | null;
  videoUrl: string | null;
  tourUrl: string | null;
  reelUrl: string | null;
  headline: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  displayPriceRule: DisplayPriceRule;
  hideUnitNumber: boolean;
  publishedAt: string | null;
  photoReadiness: Record<string, boolean>;
  previousPricePaise: number | null;
  property: {
    wing: string | null;
    unitNumber: string | null;
    totalFloors: number | null;
    bathrooms: number | null;
    balconies: number | null;
    builtUpSqft: number | null;
    superBuiltUpSqft: number | null;
    facing: Facing | null;
    view: string | null;
    furnishingInventory: { item: string; qty: number }[];
    coveredParking: number;
    openParking: number;
    ageYears: number | null;
    ocStatus: CertStatus;
    ccStatus: CertStatus;
    address: string | null;
    maintenancePaiseMonthly: number | null;
    propertyTaxPaiseYearly: number | null;
    amenityKeys: string[];
    keysLocation: string | null;
    workstations: number | null;
    cabins: number | null;
    powerLoadKw: number | null;
  };
  owner: { contactId: string; fullName: string; phone: string | null; email: string | null; relation: string } | null;
  media: ListingMediaItem[];
  priceHistory: { field: string; oldPaise: number | null; newPaise: number | null; at: string }[];
  documents: { id: string; kind: string; name: string | null; url: string; verifiedAt: string | null }[];
  publications: { channel: string; status: string; publishedAt: string | null }[];
}

export interface ListingFormOptions {
  microMarkets: { id: string; name: string; slug: string; parentName: string | null; lat: number | null; lng: number | null }[];
  buildings: { id: string; name: string; microMarketId: string; totalFloors: number | null; ageYears: number | null; ocStatus: CertStatus; amenityKeys: string[]; lat: number | null; lng: number | null; address: string | null }[];
  agents: { id: string; fullName: string }[];
  owners: { id: string; fullName: string; phone: string | null }[];
}
