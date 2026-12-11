// Zod schema for inline requirement edits (partial patch). Shared by client forms and the server action.
import { z } from 'zod';
import { furnishing, leadIntent, possessionTimeline, propertySegment, propertyType, purchasePurpose, financing, tenantProfile } from '@/db/schema/enums';

const money = z.number().int().min(0).max(10_000_000_000_00).nullable();
const area = z.number().min(0).max(1_000_000).nullable();

export const requirementPatch = z
  .object({
    intent: z.enum(leadIntent.enumValues),
    segment: z.enum(propertySegment.enumValues),
    propertyTypes: z.array(z.enum(propertyType.enumValues)).max(12),
    bhkMin: z.number().min(0).max(20).nullable(),
    bhkMax: z.number().min(0).max(20).nullable(),
    carpetMinSqft: area,
    carpetMaxSqft: area,
    budgetMinPaise: money,
    budgetMaxPaise: money,
    rentMaxPaise: money,
    depositMaxPaise: money,
    microMarketIds: z.array(z.string().uuid()).max(30),
    localityNotes: z.string().trim().max(500).nullable(),
    possession: z.enum(possessionTimeline.enumValues).nullable(),
    moveInBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    furnishing: z.array(z.enum(furnishing.enumValues)).max(6),
    parkingRequired: z.number().int().min(0).max(20).nullable(),
    purpose: z.enum(purchasePurpose.enumValues).nullable(),
    financing: z.enum(financing.enumValues).nullable(),
    loanPreapproved: z.boolean().nullable(),
    tenantProfile: z.enum(tenantProfile.enumValues).nullable(),
    petsRequired: z.boolean().nullable(),
    isNri: z.boolean(),
    language: z.string().trim().max(40).nullable(),
  })
  .partial()
  .refine((p) => p.bhkMin == null || p.bhkMax == null || p.bhkMin <= p.bhkMax, { message: 'Minimum BHK is above maximum', path: ['bhkMax'] })
  .refine((p) => p.budgetMinPaise == null || p.budgetMaxPaise == null || p.budgetMinPaise <= p.budgetMaxPaise, {
    message: 'Minimum budget is above maximum',
    path: ['budgetMaxPaise'],
  })
  .refine((p) => p.carpetMinSqft == null || p.carpetMaxSqft == null || p.carpetMinSqft <= p.carpetMaxSqft, {
    message: 'Minimum area is above maximum',
    path: ['carpetMaxSqft'],
  });

export type RequirementPatch = z.infer<typeof requirementPatch>;

export const REQUIREMENT_LABELS: Record<keyof RequirementPatch, string> = {
  intent: 'Looking to',
  segment: 'Segment',
  propertyTypes: 'Property types',
  bhkMin: 'BHK from',
  bhkMax: 'BHK to',
  carpetMinSqft: 'Carpet from',
  carpetMaxSqft: 'Carpet to',
  budgetMinPaise: 'Budget from',
  budgetMaxPaise: 'Budget up to',
  rentMaxPaise: 'Rent up to',
  depositMaxPaise: 'Deposit up to',
  microMarketIds: 'Localities',
  localityNotes: 'Locality notes',
  possession: 'Possession',
  moveInBy: 'Move in by',
  furnishing: 'Furnishing',
  parkingRequired: 'Parking',
  purpose: 'Purpose',
  financing: 'Financing',
  loanPreapproved: 'Loan pre-approved',
  tenantProfile: 'Tenant profile',
  petsRequired: 'Pets',
  isNri: 'NRI',
  language: 'Language',
};
