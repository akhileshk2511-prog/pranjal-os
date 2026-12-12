// What a plain-language search turns into. The LLM (or the offline parser) fills this shape; it is validated with zod
// and then mapped onto the existing typed filters (listings ListFilters, the lead search below). Never SQL.
import { z } from 'zod';

export const NL_LISTING_TYPES = ['rent', 'resale', 'lease', 'new_project', 'pre_leased'] as const;
export const NL_PROPERTY_TYPES = ['apartment', 'villa', 'row_house', 'penthouse', 'studio', 'office', 'shop', 'showroom', 'warehouse'] as const;
export const NL_FURNISHINGS = ['unfurnished', 'semi_furnished', 'fully_furnished'] as const;
export const NL_TEMPERATURES = ['hot', 'warm', 'cold'] as const;
export const NL_LEAD_STATUSES = ['new', 'open', 'won', 'lost', 'dormant'] as const;
export const NL_INTENTS = ['buy', 'rent', 'lease', 'invest', 'sell', 'let_out'] as const;

export const nlQuerySchema = z.object({
  target: z.enum(['listings', 'leads']),
  listingTypes: z.array(z.enum(NL_LISTING_TYPES)).max(5).default([]),
  propertyTypes: z.array(z.enum(NL_PROPERTY_TYPES)).max(9).default([]),
  bhk: z.array(z.number().int().min(1).max(4)).max(4).default([]),
  furnishing: z.array(z.enum(NL_FURNISHINGS)).max(3).default([]),
  /** Whole rupees (not paise): a monthly rent for rentals, a price otherwise. */
  minRupees: z.number().int().min(0).max(10_000_000_000).nullable().default(null),
  maxRupees: z.number().int().min(0).max(10_000_000_000).nullable().default(null),
  /** Micro-market names exactly as the org's list spells them. */
  areas: z.array(z.string().max(60)).max(6).default([]),
  temperature: z.array(z.enum(NL_TEMPERATURES)).max(3).default([]),
  leadStatus: z.array(z.enum(NL_LEAD_STATUSES)).max(5).default([]),
  intent: z.array(z.enum(NL_INTENTS)).max(6).default([]),
  mine: z.boolean().default(false),
  createdWithinDays: z.number().int().min(1).max(365).nullable().default(null),
  quietForDays: z.number().int().min(1).max(365).nullable().default(null),
  /** Leftover words worth a text match (a building or a name), or null. */
  keywords: z.string().max(80).nullable().default(null),
});
export type NlQuery = z.output<typeof nlQuerySchema>;

export const emptyNlQuery = (target: NlQuery['target'] = 'listings'): NlQuery => nlQuerySchema.parse({ target });

/** The lead side of a search, mapped from NlQuery (ids resolved, money in paise). */
export const leadSearchSchema = z.object({
  temperature: z.array(z.enum(NL_TEMPERATURES)).default([]),
  status: z.array(z.enum(NL_LEAD_STATUSES)).default([]),
  intent: z.array(z.enum(NL_INTENTS)).default([]),
  microMarketIds: z.array(z.uuid()).default([]),
  bhk: z.array(z.number().int().min(1).max(4)).default([]),
  minBudgetPaise: z.number().int().nullable().default(null),
  maxBudgetPaise: z.number().int().nullable().default(null),
  mine: z.boolean().default(false),
  createdWithinDays: z.number().int().nullable().default(null),
  quietForDays: z.number().int().nullable().default(null),
  q: z.string().max(80).nullable().default(null),
  limit: z.number().int().min(1).max(200).default(50),
});
export type LeadSearch = z.output<typeof leadSearchSchema>;

/** One human-readable chip per applied filter, so people can see exactly what was understood. */
export interface NlChip {
  key: string;
  label: string;
}
