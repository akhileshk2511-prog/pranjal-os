import { z } from 'zod';
import { normalisePhone } from '@/lib/format';

export const OWNER_ROLES = ['owner', 'landlord'] as const;
export const MANDATE_KINDS = ['exclusive', 'non_exclusive', 'open'] as const;
export const MANDATE_STATUSES = ['draft', 'active', 'expired', 'terminated'] as const;
export const OWNER_RELATIONS = ['owner', 'co_owner', 'poa_holder', 'family_rep'] as const;
export const PROPERTY_TYPES = ['apartment', 'villa', 'row_house', 'penthouse', 'studio', 'pg_coliving', 'office', 'shop', 'showroom', 'warehouse', 'land', 'building'] as const;
export const FURNISHINGS = ['unfurnished', 'semi_furnished', 'fully_furnished', 'bare_shell', 'warm_shell', 'plug_and_play'] as const;

export const MANDATE_KIND_LABELS: Record<(typeof MANDATE_KINDS)[number], string> = { exclusive: 'Exclusive', non_exclusive: 'Non-exclusive', open: 'Open' };
export const MANDATE_STATUS_LABELS: Record<(typeof MANDATE_STATUSES)[number], string> = { draft: 'Draft', active: 'Active', expired: 'Expired', terminated: 'Terminated' };
export const RELATION_LABELS: Record<(typeof OWNER_RELATIONS)[number], string> = { owner: 'Owner', co_owner: 'Co-owner', poa_holder: 'POA holder', family_rep: 'Family representative' };
export const PROPERTY_TYPE_LABELS: Record<(typeof PROPERTY_TYPES)[number], string> = {
  apartment: 'Apartment', villa: 'Villa or bungalow', row_house: 'Row house', penthouse: 'Penthouse', studio: 'Studio', pg_coliving: 'PG or co-living',
  office: 'Office', shop: 'Shop', showroom: 'Showroom', warehouse: 'Warehouse', land: 'Land or plot', building: 'Whole building',
};
export const FURNISHING_LABELS: Record<(typeof FURNISHINGS)[number], string> = {
  unfurnished: 'Unfurnished', semi_furnished: 'Semi-furnished', fully_furnished: 'Fully furnished', bare_shell: 'Bare shell', warm_shell: 'Warm shell', plug_and_play: 'Plug and play',
};

const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

export const phoneField = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const p = normalisePhone(v);
    if (!p) {
      ctx.addIssue({ code: 'custom', message: 'Enter a 10 digit mobile number' });
      return z.NEVER;
    }
    return p;
  });

export const ownerInput = z.object({
  fullName: z.string().trim().min(2, 'Enter the owner name').max(120),
  primaryPhone: phoneField,
  primaryEmail: z.email('Enter a valid email').optional().or(z.literal('')).transform((v) => (v ? v.toLowerCase() : null)),
  roles: z.array(z.enum(OWNER_ROLES)).min(1, 'Pick owner, landlord or both'),
  language: z.enum(['en', 'hi', 'mr']).nullish(),
  isNri: z.boolean().default(false),
  city: optText(80),
  notes: optText(2000),
  ownerUserId: z.uuid().nullish(),
});
export type OwnerInput = z.input<typeof ownerInput>;
export const ownerUpdate = ownerInput.extend({ id: z.uuid() });

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date');

export const mandateInput = z
  .object({
    propertyId: z.uuid('Pick the property'),
    ownerContactId: z.uuid(),
    kind: z.enum(MANDATE_KINDS),
    status: z.enum(MANDATE_STATUSES).default('active'),
    startDate: isoDate,
    endDate: isoDate,
    commissionPercent: z.number().min(0).max(10).nullish(),
    commissionMonths: z.number().min(0).max(6).nullish(),
    commissionTerms: optText(1000),
  })
  .refine((m) => m.endDate >= m.startDate, { path: ['endDate'], message: 'End date must be after the start date' })
  .refine((m) => m.commissionPercent != null || m.commissionMonths != null || !!m.commissionTerms, {
    path: ['commissionTerms'],
    message: 'Add the commission: a percentage, months of rent or written terms',
  });
export type MandateInput = z.input<typeof mandateInput>;
export const mandateUpdate = z.intersection(mandateInput, z.object({ id: z.uuid() }));

export const newPropertyInput = z.object({
  buildingId: z.uuid().nullish(),
  microMarketId: z.uuid('Pick a micro-market'),
  propertyType: z.enum(PROPERTY_TYPES),
  segment: z.enum(['residential', 'commercial']).default('residential'),
  wing: optText(10),
  unitNumber: optText(20),
  floorNumber: z.number().int().min(-3).max(150).nullish(),
  totalFloors: z.number().int().min(1).max(150).nullish(),
  bhk: z.number().min(0.5).max(12).nullish(),
  carpetSqft: z.number().min(50, 'Check the carpet area').max(500000).nullish(),
  furnishing: z.enum(FURNISHINGS).nullish(),
});

export const linkPropertyInput = z
  .object({
    ownerContactId: z.uuid(),
    relation: z.enum(OWNER_RELATIONS).default('owner'),
    propertyId: z.uuid().nullish(),
    property: newPropertyInput.nullish(),
  })
  .refine((v) => !!v.propertyId !== !!v.property, { message: 'Pick an existing property or describe a new one', path: ['propertyId'] });
export type LinkPropertyInput = z.input<typeof linkPropertyInput>;

export const idInput = z.object({ id: z.uuid() });
