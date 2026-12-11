// Client-safe listing vocabularies, labels and the status machine.
import type {
  certStatus, displayPriceRule, facing, furnishing, listingStatus, listingType, petPolicy, priceQualifier,
  propertySegment, propertyType, tenantProfile, documentKind, listingMediaRole,
} from '@/db/schema/enums';

type V<T extends { enumValues: readonly string[] }> = T['enumValues'][number];

export type ListingType = V<typeof listingType>;
export type ListingStatus = V<typeof listingStatus>;
export type PropertyType = V<typeof propertyType>;
export type Segment = V<typeof propertySegment>;
export type Furnishing = V<typeof furnishing>;
export type Facing = V<typeof facing>;
export type CertStatus = V<typeof certStatus>;
export type PriceQualifier = V<typeof priceQualifier>;
export type TenantProfile = V<typeof tenantProfile>;
export type PetPolicy = V<typeof petPolicy>;
export type DisplayPriceRule = V<typeof displayPriceRule>;
export type DocumentKind = V<typeof documentKind>;
export type MediaRole = V<typeof listingMediaRole>;

export const LISTING_TYPES = ['rent', 'resale', 'lease', 'new_project', 'pre_leased', 'redevelopment'] as const satisfies readonly ListingType[];
export const LISTING_STATUSES = ['draft', 'available', 'on_hold', 'under_offer', 'sold', 'rented', 'off_market', 'expired'] as const satisfies readonly ListingStatus[];
export const PROPERTY_TYPES = ['apartment', 'villa', 'row_house', 'penthouse', 'studio', 'pg_coliving', 'office', 'shop', 'showroom', 'warehouse', 'land', 'building'] as const satisfies readonly PropertyType[];
export const FURNISHINGS = ['unfurnished', 'semi_furnished', 'fully_furnished', 'bare_shell', 'warm_shell', 'plug_and_play'] as const satisfies readonly Furnishing[];
export const FACINGS = ['north', 'south', 'east', 'west', 'north_east', 'north_west', 'south_east', 'south_west'] as const satisfies readonly Facing[];
export const CERT_STATUSES = ['received', 'partial', 'pending', 'not_applicable', 'unknown'] as const satisfies readonly CertStatus[];
export const PRICE_QUALIFIERS = ['negotiable', 'fixed', 'on_request', 'all_inclusive', 'plus_taxes', 'starting_from'] as const satisfies readonly PriceQualifier[];
export const TENANT_PROFILES = ['any', 'family', 'working_professionals', 'company_lease', 'students'] as const satisfies readonly TenantProfile[];
export const PET_POLICIES = ['allowed', 'negotiable', 'not_allowed'] as const satisfies readonly PetPolicy[];
export const DISPLAY_PRICE_RULES = ['show', 'on_request', 'range'] as const satisfies readonly DisplayPriceRule[];

export const LISTING_TYPE_LABEL: Record<ListingType, string> = {
  rent: 'Rent', resale: 'Resale', lease: 'Commercial lease', new_project: 'New project', pre_leased: 'Pre-leased', redevelopment: 'Redevelopment',
};
export const STATUS_LABEL: Record<ListingStatus, string> = {
  draft: 'Draft', available: 'Available', on_hold: 'On hold', under_offer: 'Under offer', sold: 'Sold', rented: 'Rented', off_market: 'Off-market', expired: 'Expired',
};
/** Badge tone per status, mapped to design-system status colours. */
export const STATUS_TONE: Record<ListingStatus, 'neutral' | 'success' | 'warning' | 'info' | 'danger' | 'brand'> = {
  draft: 'neutral', available: 'success', on_hold: 'warning', under_offer: 'info', sold: 'brand', rented: 'brand', off_market: 'neutral', expired: 'danger',
};
export const PROPERTY_TYPE_LABEL: Record<PropertyType, string> = {
  apartment: 'Flat', villa: 'Bungalow', row_house: 'Row house', penthouse: 'Penthouse', studio: 'Studio', pg_coliving: 'PG / co-living',
  office: 'Office', shop: 'Shop', showroom: 'Showroom', warehouse: 'Warehouse', land: 'Plot', building: 'Building',
};
export const FURNISHING_LABEL: Record<Furnishing, string> = {
  unfurnished: 'Unfurnished', semi_furnished: 'Semi-furnished', fully_furnished: 'Fully furnished', bare_shell: 'Bare shell', warm_shell: 'Warm shell', plug_and_play: 'Plug and play',
};
export const FACING_LABEL: Record<Facing, string> = {
  north: 'North', south: 'South', east: 'East', west: 'West', north_east: 'North-east', north_west: 'North-west', south_east: 'South-east', south_west: 'South-west',
};
export const CERT_LABEL: Record<CertStatus, string> = {
  received: 'Received', partial: 'Partial', pending: 'Pending', not_applicable: 'Not applicable', unknown: 'Not known',
};
export const QUALIFIER_LABEL: Record<PriceQualifier, string> = {
  negotiable: 'Negotiable', fixed: 'Fixed', on_request: 'Price on request', all_inclusive: 'All inclusive', plus_taxes: 'Plus taxes', starting_from: 'Starting from',
};
export const TENANT_LABEL: Record<TenantProfile, string> = {
  any: 'Anyone', family: 'Family', working_professionals: 'Working professionals', company_lease: 'Company lease', students: 'Students',
};
export const PET_LABEL: Record<PetPolicy, string> = { allowed: 'Pets allowed', negotiable: 'Pets negotiable', not_allowed: 'No pets' };

export const RESIDENTIAL_TYPES: readonly PropertyType[] = ['apartment', 'villa', 'row_house', 'penthouse', 'studio', 'pg_coliving'];
export const COMMERCIAL_TYPES: readonly PropertyType[] = ['office', 'shop', 'showroom', 'warehouse'];

export const ROOM_TAGS = ['living', 'kitchen', 'bedroom_1', 'bedroom_2', 'bedroom_3', 'bathroom', 'balcony', 'view', 'building', 'amenity', 'floor_plan', 'other'] as const;
export type RoomTag = (typeof ROOM_TAGS)[number];
export const ROOM_TAG_LABEL: Record<RoomTag, string> = {
  living: 'Living room', kitchen: 'Kitchen', bedroom_1: 'Bedroom 1', bedroom_2: 'Bedroom 2', bedroom_3: 'Bedroom 3', bathroom: 'Bathroom',
  balcony: 'Balcony', view: 'View', building: 'Building', amenity: 'Amenity', floor_plan: 'Floor plan', other: 'Other',
};

export const AMENITIES = [
  'lift', 'power_backup', 'security', 'cctv', 'gym', 'swimming_pool', 'clubhouse', 'garden', 'play_area', 'intercom',
  'gas_pipeline', 'water_storage', 'visitor_parking', 'jogging_track', 'fire_safety', 'rain_water_harvesting',
] as const;
export const AMENITY_LABEL: Record<(typeof AMENITIES)[number], string> = {
  lift: 'Lift', power_backup: 'Power backup', security: '24x7 security', cctv: 'CCTV', gym: 'Gym', swimming_pool: 'Swimming pool',
  clubhouse: 'Clubhouse', garden: 'Garden', play_area: 'Kids play area', intercom: 'Intercom', gas_pipeline: 'Piped gas',
  water_storage: 'Water storage', visitor_parking: 'Visitor parking', jogging_track: 'Jogging track', fire_safety: 'Fire safety',
  rain_water_harvesting: 'Rain water harvesting',
};

/**
 * Allowed status transitions. Draft can only go live (or off-market). Closed states can be re-opened.
 * Expired is set by a job but can be revived to Available.
 */
export const STATUS_TRANSITIONS: Record<ListingStatus, readonly ListingStatus[]> = {
  draft: ['available', 'off_market'],
  available: ['on_hold', 'under_offer', 'sold', 'rented', 'off_market', 'expired', 'draft'],
  on_hold: ['available', 'under_offer', 'off_market', 'sold', 'rented'],
  under_offer: ['available', 'on_hold', 'sold', 'rented', 'off_market'],
  sold: ['available', 'off_market'],
  rented: ['available', 'off_market'],
  off_market: ['available', 'draft'],
  expired: ['available', 'off_market'],
};

export function canTransition(from: ListingStatus, to: ListingStatus): boolean {
  return from === to || STATUS_TRANSITIONS[from].includes(to);
}

/** Closing statuses only make sense for some listing types. */
export function statusFitsType(status: ListingStatus, type: ListingType): boolean {
  if (status === 'rented') return type === 'rent' || type === 'lease';
  if (status === 'sold') return type !== 'rent' && type !== 'lease';
  return true;
}

/** Statuses on the board, in column order. */
export const BOARD_COLUMNS: readonly ListingStatus[] = ['draft', 'available', 'on_hold', 'under_offer', 'rented', 'sold', 'off_market', 'expired'];

export function isRental(type: ListingType): boolean {
  return type === 'rent' || type === 'lease';
}
