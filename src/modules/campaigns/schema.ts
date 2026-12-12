// Zod contracts for campaigns and the 6-step wizard (shared by client forms and server actions).
import { z } from 'zod';

export const CAMPAIGN_KINDS = ['project', 'umbrella', 'listing', 'brand', 'calling'] as const;
export const CAMPAIGN_STATUSES = ['draft', 'active', 'paused', 'ended'] as const;
export type CampaignKind = (typeof CAMPAIGN_KINDS)[number];
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const KIND_LABEL: Record<CampaignKind, string> = {
  project: 'New project',
  umbrella: 'Umbrella by location',
  listing: 'Single listing',
  brand: 'Brand',
  calling: 'Calling campaign',
};
export const STATUS_LABEL: Record<CampaignStatus, string> = { draft: 'Draft', active: 'Active', paused: 'Paused', ended: 'Ended' };

export const WIZARD_STEPS = [
  { n: 1, key: 'overview', label: 'Overview' },
  { n: 2, key: 'emails', label: 'Tracking emails' },
  { n: 3, key: 'numbers', label: 'Tracking numbers' },
  { n: 4, key: 'channels', label: 'Input channels' },
  { n: 5, key: 'sms', label: 'SMS short codes' },
  { n: 6, key: 'review', label: 'Review' },
] as const;

/** Source keys that can be an input channel, in display order. */
export const CHANNEL_SOURCES = [
  { key: 'meta_lead_ads', label: 'Meta lead ads', refLabel: 'Meta form id' },
  { key: 'click_to_whatsapp', label: 'Click-to-WhatsApp ads', refLabel: 'Ad set id' },
  { key: 'google_ads', label: 'Google lead form', refLabel: 'Google form id' },
  { key: '99acres', label: '99acres', refLabel: 'Portal account id' },
  { key: 'magicbricks', label: 'MagicBricks', refLabel: 'Portal account id' },
  { key: 'housing', label: 'Housing.com', refLabel: 'Portal account id' },
  { key: 'nobroker', label: 'NoBroker', refLabel: 'Portal account id' },
  { key: 'square_yards', label: 'Square Yards', refLabel: 'Portal account id' },
  { key: 'website', label: 'Pranjal website', refLabel: 'Page or form' },
  { key: 'website_embed', label: 'Embedded form on another site', refLabel: 'Form key (generated)' },
  { key: 'instagram', label: 'Instagram comments and DMs', refLabel: 'Keyword' },
  { key: 'whatsapp', label: 'WhatsApp', refLabel: 'Number or keyword' },
  { key: 'walk_in', label: 'Walk-ins', refLabel: 'Branch' },
  { key: 'referral', label: 'Referrals', refLabel: 'Programme' },
  { key: 'channel_partner', label: 'Channel partners', refLabel: 'Partner programme' },
] as const;

const optionalUuid = z
  .union([z.uuid(), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v ? v : null));
const optionalDate = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date'), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v ? v : null));

export const overviewSchema = z
  .object({
    id: z.uuid().optional(),
    name: z.string().trim().min(3, 'Give the campaign a name').max(120),
    code: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/, 'Use 3 to 48 lowercase letters, numbers and dashes')
      .optional(),
    kind: z.enum(CAMPAIGN_KINDS),
    projectId: optionalUuid,
    microMarketIds: z.array(z.uuid()).max(20).default([]),
    ownerUserId: optionalUuid,
    startDate: optionalDate,
    endDate: optionalDate,
    /** Whole rupees in the form; stored as paise. */
    budgetRupees: z.coerce.number().int().min(0).max(100_000_000).nullable().optional(),
    description: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((v) => v.kind !== 'project' || !!v.projectId, { path: ['projectId'], message: 'Pick the project' })
  .refine((v) => v.kind !== 'umbrella' || v.microMarketIds.length > 0, { path: ['microMarketIds'], message: 'Pick at least one locality' })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, { path: ['endDate'], message: 'End date is before the start date' });
export type OverviewInput = z.input<typeof overviewSchema>;

export const trackingEmailSchema = z.object({
  campaignId: z.uuid(),
  /** Local part tag; defaults to the campaign code. */
  tag: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{0,46}$/, 'Letters, numbers and dashes only')
    .optional(),
  sourceKey: z.string().max(60).optional().nullable(),
  parser: z.enum(['99acres', 'magicbricks', 'housing', 'nobroker', 'square_yards']).optional().nullable(),
});

export const trackingNumberSchema = z.object({
  campaignId: z.uuid(),
  label: z.string().trim().min(2, 'Say where this number is used').max(80),
  sourceKey: z.string().max(60).optional().nullable(),
  forwardTo: z.string().max(80).optional().nullable(),
});

export const channelSchema = z.object({
  campaignId: z.uuid(),
  sourceKey: z.string().min(2).max(60),
  subSource: z.string().trim().max(120).optional().nullable(),
  externalRef: z.string().trim().max(200).optional().nullable(),
  /** Embedded forms only: sites allowed to post, e.g. https://example.com */
  allowedOrigins: z.array(z.url().max(200)).max(10).optional(),
});

export const shortCodeSchema = z.object({
  campaignId: z.uuid(),
  shortCode: z.string().trim().regex(/^\d{5,6}$/, 'Short codes are 5 or 6 digits').default('56161'),
  keyword: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,12}( [A-Z0-9]{2,12})?$/, 'One or two words, letters and numbers only'),
});

export const idSchema = z.object({ id: z.uuid() });
export const statusSchema = z.object({ id: z.uuid(), status: z.enum(CAMPAIGN_STATUSES) });
export const stepSchema = z.object({ id: z.uuid(), step: z.number().int().min(1).max(6) });
