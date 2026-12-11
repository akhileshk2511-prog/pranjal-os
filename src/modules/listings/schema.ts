// Zod schemas for listing inputs, shared by the form (client) and server actions.
import { z } from 'zod';
import { fairHousingError } from '@/lib/fair-housing';
import {
  CERT_STATUSES, DISPLAY_PRICE_RULES, FACINGS, FURNISHINGS, LISTING_STATUSES, LISTING_TYPES, PET_POLICIES,
  PRICE_QUALIFIERS, PROPERTY_TYPES, ROOM_TAGS, TENANT_PROFILES, isRental,
} from './constants';

const uuid = z.uuid();
const optUuid = z.uuid().nullish();
const money = z.number().int().min(0).max(1_000_000_000_000_00).nullish(); // paise, up to ₹10 lakh crore
const sqftN = z.number().min(0).max(10_000_000).nullish();
const smallInt = (max: number) => z.number().int().min(0).max(max).nullish();
const text = (max: number) => z.string().trim().max(max).nullish();

/** Public copy must pass the fair-housing guard. */
const publicText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .superRefine((v, ctx) => {
      const err = fairHousingError(v);
      if (err) ctx.addIssue({ code: 'custom', message: err });
    });

/** Physical property facts. */
export const propertyFields = {
  propertyType: z.enum(PROPERTY_TYPES),
  buildingId: optUuid,
  microMarketId: uuid,
  wing: text(20),
  unitNumber: text(20),
  floorNumber: z.number().int().min(-3).max(150).nullish(),
  totalFloors: smallInt(150),
  bhk: z.number().min(0).max(20).multipleOf(0.5).nullish(),
  bathrooms: smallInt(20),
  balconies: smallInt(20),
  carpetSqft: sqftN,
  builtUpSqft: sqftN,
  superBuiltUpSqft: sqftN,
  facing: z.enum(FACINGS).nullish(),
  view: text(120),
  furnishing: z.enum(FURNISHINGS).nullish(),
  furnishingInventory: z.array(z.object({ item: z.string().trim().min(1).max(60), qty: z.number().int().min(0).max(99) })).max(80).optional(),
  coveredParking: smallInt(20),
  openParking: smallInt(20),
  ageYears: smallInt(150),
  ocStatus: z.enum(CERT_STATUSES).optional(),
  ccStatus: z.enum(CERT_STATUSES).optional(),
  address: text(300),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  maintenancePaiseMonthly: money,
  propertyTaxPaiseYearly: money,
  amenityKeys: z.array(z.string().max(40)).max(60).optional(),
  keysLocation: text(200),
  workstations: z.number().int().min(0).max(100000).nullish(),
  cabins: smallInt(500),
  powerLoadKw: z.number().min(0).max(100000).nullish(),
};

/** Commercial offer facts. */
export const listingFields = {
  listingType: z.enum(LISTING_TYPES),
  title: publicText(140),
  description: publicText(5000),
  highlights: z.array(z.string().trim().min(1).max(120)).max(12).optional(),
  pricePaise: money,
  rentPaiseMonthly: money,
  depositPaise: money,
  maintenanceIncluded: z.boolean().nullish(),
  priceQualifier: z.enum(PRICE_QUALIFIERS).optional(),
  brokerageTerms: text(300),
  brokeragePercent: z.number().min(0).max(100).nullish(),
  brokerageMonths: z.number().min(0).max(24).nullish(),
  availableFrom: z.iso.date().nullish(),
  lockInMonths: smallInt(120),
  preferredTenants: z.array(z.enum(TENANT_PROFILES)).max(5).optional(),
  petPolicy: z.enum(PET_POLICIES).nullish(),
  exclusive: z.boolean().optional(),
  agentUserId: optUuid,
  ownerContactId: optUuid,
  internalNotes: text(5000),
  videoUrl: z.url().max(500).nullish().or(z.literal('')),
  tourUrl: z.url().max(500).nullish().or(z.literal('')),
  reelUrl: z.url().max(500).nullish().or(z.literal('')),
};

/** Create: the minimum to save a draft. Everything else can be filled by autosave. */
export const createListingInput = z
  .object({
    ...propertyFields,
    ...listingFields,
    status: z.enum(['draft', 'available']).default('draft'),
    /** Client generated id so the form and media uploads can start before the first save returns. */
    id: z.uuid().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.status === 'available') {
      if (isRental(v.listingType) && !v.rentPaiseMonthly) ctx.addIssue({ code: 'custom', path: ['rentPaiseMonthly'], message: 'Add the monthly rent to make this live' });
      if (!isRental(v.listingType) && !v.pricePaise && v.priceQualifier !== 'on_request')
        ctx.addIssue({ code: 'custom', path: ['pricePaise'], message: 'Add the price or mark it price on request' });
      if (!v.carpetSqft && !v.builtUpSqft && !v.superBuiltUpSqft) ctx.addIssue({ code: 'custom', path: ['carpetSqft'], message: 'Add the carpet area' });
    }
  });
export type CreateListingInput = z.input<typeof createListingInput>;

/** Field level autosave: any subset of fields. */
export const updateListingInput = z.object({
  id: uuid,
  patch: z.object({ ...propertyFields, ...listingFields }).partial(),
});
export type UpdateListingInput = z.input<typeof updateListingInput>;
export type ListingPatch = UpdateListingInput['patch'];

export const changeStatusInput = z.object({
  id: uuid,
  status: z.enum(LISTING_STATUSES),
  /** Undo of a move made moments ago: allowed back to the previous status even where the forward rule would block it. */
  undo: z.object({ from: z.enum(LISTING_STATUSES), republish: z.boolean() }).optional(),
});

export const publishInput = z.object({
  id: uuid,
  published: z.boolean(),
});

export const websiteFieldsInput = z.object({
  id: uuid,
  headline: publicText(120),
  seoTitle: text(70),
  seoDescription: text(170),
  featured: z.boolean().optional(),
  hideUnitNumber: z.boolean().optional(),
  displayPriceRule: z.enum(DISPLAY_PRICE_RULES).optional(),
});

export const idInput = z.object({ id: uuid });

export const reorderMediaInput = z.object({ listingId: uuid, orderedIds: z.array(uuid).min(1).max(200) });
export const mediaItemInput = z.object({ listingId: uuid, listingMediaId: uuid });
export const roomTagInput = z.object({ listingId: uuid, listingMediaId: uuid, roomTag: z.enum(ROOM_TAGS).nullable() });

export const listFiltersInput = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.array(z.enum(LISTING_TYPES)).optional(),
  status: z.array(z.enum(LISTING_STATUSES)).optional(),
  propertyType: z.array(z.enum(PROPERTY_TYPES)).optional(),
  microMarketId: z.array(z.uuid()).optional(),
  bhk: z.array(z.number()).optional(),
  furnishing: z.array(z.enum(FURNISHINGS)).optional(),
  minPaise: z.number().int().optional(),
  maxPaise: z.number().int().optional(),
  agentUserId: z.array(z.uuid()).optional(),
  ownerContactId: z.uuid().optional(),
  buildingId: z.uuid().optional(),
  published: z.boolean().optional(),
  mine: z.boolean().optional(),
  limit: z.number().int().min(1).max(5000).optional(),
});
export type ListFilters = z.infer<typeof listFiltersInput>;
