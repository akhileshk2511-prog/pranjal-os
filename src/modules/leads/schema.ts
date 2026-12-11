// Leads list, new lead form, bulk actions and merge: shared zod schemas and labels (client + server).
import { z } from 'zod';

export const INTENTS = ['buy', 'rent', 'lease', 'invest', 'sell', 'let_out'] as const;
export const INTENT_LABEL: Record<(typeof INTENTS)[number], string> = {
  buy: 'Buy', rent: 'Rent', lease: 'Lease', invest: 'Invest', sell: 'Sell', let_out: 'Let out',
};
export const SEGMENTS = ['residential', 'commercial'] as const;
export const TEMPERATURES = ['hot', 'warm', 'cold'] as const;
export const TEMP_LABEL: Record<(typeof TEMPERATURES)[number], string> = { hot: 'Hot', warm: 'Warm', cold: 'Cold' };
export const STATUSES = ['new', 'open', 'won', 'lost', 'junk', 'dormant'] as const;
export const POSSESSIONS = ['immediate', 'within_3m', 'within_6m', 'within_1y', 'beyond_1y', 'flexible'] as const;
export const POSSESSION_LABEL: Record<(typeof POSSESSIONS)[number], string> = {
  immediate: 'Immediate', within_3m: 'Within 3 months', within_6m: 'Within 6 months', within_1y: 'Within a year', beyond_1y: 'Beyond a year', flexible: 'Flexible',
};
export const FURNISHINGS = ['unfurnished', 'semi_furnished', 'fully_furnished', 'bare_shell', 'warm_shell', 'plug_and_play'] as const;
export const FURNISHING_LABEL: Record<(typeof FURNISHINGS)[number], string> = {
  unfurnished: 'Unfurnished', semi_furnished: 'Semi furnished', fully_furnished: 'Fully furnished', bare_shell: 'Bare shell', warm_shell: 'Warm shell', plug_and_play: 'Plug and play',
};
export const PURPOSES = ['self_use', 'investment', 'both'] as const;
export const PURPOSE_LABEL: Record<(typeof PURPOSES)[number], string> = { self_use: 'Self use', investment: 'Investment', both: 'Both' };
export const FINANCING = ['home_loan', 'cash', 'mixed', 'undecided'] as const;
export const FINANCING_LABEL: Record<(typeof FINANCING)[number], string> = { home_loan: 'Home loan', cash: 'Cash', mixed: 'Loan and cash', undecided: 'Undecided' };
export const PROPERTY_TYPES = ['apartment', 'villa', 'row_house', 'penthouse', 'studio', 'pg_coliving', 'office', 'shop', 'showroom', 'warehouse', 'land', 'building'] as const;

/** Sources staff can pick on a manual add. Keys match lead_sources.key. */
export const MANUAL_SOURCES: { key: string; label: string }[] = [
  { key: 'walk_in', label: 'Walk-in' },
  { key: 'inbound_call', label: 'Inbound call' },
  { key: 'missed_call', label: 'Missed call' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'referral', label: 'Referral' },
  { key: 'co_broker', label: 'Co-broker' },
  { key: 'channel_partner', label: 'Channel partner' },
  { key: 'cold_list', label: 'Cold calling list' },
  { key: '99acres', label: '99acres' },
  { key: 'magicbricks', label: 'MagicBricks' },
  { key: 'housing', label: 'Housing.com' },
  { key: 'nobroker', label: 'NoBroker' },
  { key: 'square_yards', label: 'Square Yards' },
  { key: 'meta_lead_ads', label: 'Meta lead ads' },
  { key: 'google_ads', label: 'Google ads' },
  { key: 'website', label: 'Website' },
  { key: 'manual', label: 'Other' },
];

const rupees = z.number().int().nonnegative().max(1_000_000_000_000).nullable().optional(); // paise

export const requirementInput = z
  .object({
    intent: z.enum(INTENTS),
    segment: z.enum(SEGMENTS).default('residential'),
    propertyTypes: z.array(z.enum(PROPERTY_TYPES)).max(12).default([]),
    bhkMin: z.number().min(0).max(20).nullable().optional(),
    bhkMax: z.number().min(0).max(20).nullable().optional(),
    carpetMinSqft: z.number().min(0).max(1_000_000).nullable().optional(),
    carpetMaxSqft: z.number().min(0).max(1_000_000).nullable().optional(),
    budgetMinPaise: rupees,
    budgetMaxPaise: rupees,
    rentMaxPaise: rupees,
    depositMaxPaise: rupees,
    microMarketIds: z.array(z.uuid()).max(30).default([]),
    possession: z.enum(POSSESSIONS).nullable().optional(),
    furnishing: z.array(z.enum(FURNISHINGS)).max(6).default([]),
    parkingRequired: z.number().int().min(0).max(20).nullable().optional(),
    purpose: z.enum(PURPOSES).nullable().optional(),
    financing: z.enum(FINANCING).nullable().optional(),
    loanPreapproved: z.boolean().nullable().optional(),
  })
  .refine((r) => r.bhkMin == null || r.bhkMax == null || r.bhkMin <= r.bhkMax, { message: 'Minimum BHK is above maximum', path: ['bhkMax'] })
  .refine((r) => r.budgetMinPaise == null || r.budgetMaxPaise == null || r.budgetMinPaise <= r.budgetMaxPaise, {
    message: 'Minimum budget is above maximum',
    path: ['budgetMaxPaise'],
  })
  .refine((r) => r.carpetMinSqft == null || r.carpetMaxSqft == null || r.carpetMinSqft <= r.carpetMaxSqft, {
    message: 'Minimum carpet is above maximum',
    path: ['carpetMaxSqft'],
  });
export type RequirementInput = z.input<typeof requirementInput>;

export const newLeadInput = z.object({
  name: z.string().trim().min(2, 'Enter the name').max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => /^[6-9]\d{9}$/.test(phoneDigits(v)), 'Enter a 10 digit Indian mobile number'),
  email: z.email('Enter a valid email').max(200).optional().or(z.literal('').transform(() => undefined)),
  source: z.string().min(2).max(60),
  subSource: z.string().trim().max(120).optional(),
  campaignId: z.uuid().optional().or(z.literal('').transform(() => undefined)),
  ownerUserId: z.uuid().optional().or(z.literal('').transform(() => undefined)),
  note: z.string().trim().max(2000).optional(),
  consent: z.literal(true, { error: 'Confirm the person agreed to be contacted' }),
  requirement: requirementInput,
});
export type NewLeadInput = z.input<typeof newLeadInput>;

/** Last 10 digits of a phone typed in any format (+91, 0 prefix, spaces). */
export function phoneDigits(input: string): string {
  const d = input.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d.length > 10 ? d.slice(-10) : d;
}

export const duplicateCheckInput = z.object({
  phone: z.string().max(20).optional(),
  email: z.string().max(200).optional(),
  name: z.string().max(120).optional(),
});

export const bulkIds = z.array(z.uuid()).min(1).max(5000);
export const bulkReassignInput = z.object({ leadIds: bulkIds, ownerUserId: z.uuid().nullable() });
export const undoReassignInput = z.object({ changes: z.array(z.object({ leadId: z.uuid(), ownerUserId: z.uuid().nullable() })).min(1).max(5000) });
export const bulkTagInput = z.object({ leadIds: bulkIds, tag: z.string().trim().min(1).max(40) });
export const bulkStageInput = z.object({ leadIds: bulkIds, stageId: z.uuid() });
export const exportLogInput = z.object({ count: z.number().int().min(0).max(100_000), format: z.enum(['csv', 'xlsx']), filters: z.record(z.string(), z.unknown()).optional() });
export const reEngageInput = z.object({ leadId: z.uuid(), note: z.string().max(500).optional() });

export const MERGE_FIELDS = ['fullName', 'primaryPhone', 'primaryEmail', 'language', 'city', 'ownerUserId', 'notes'] as const;
export type MergeField = (typeof MERGE_FIELDS)[number];
export const mergeInput = z.object({
  survivorId: z.uuid(),
  mergedId: z.uuid(),
  /** For each field, which contact's value to keep. Missing fields keep the survivor's value. */
  winners: z.partialRecord(z.enum(MERGE_FIELDS), z.enum(['survivor', 'merged'])).default({}),
});
export type MergeInput = z.input<typeof mergeInput>;

export const listPageInput = z.object({
  cursor: z.object({ createdAt: z.string(), id: z.uuid() }).nullable().optional(),
  limit: z.number().int().min(1).max(5000).default(1000),
});
export type ListPageInput = z.input<typeof listPageInput>;
