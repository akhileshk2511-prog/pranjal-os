// Input contract for captureLead(), the single entry point for every inbound lead
// (website forms, WhatsApp and call clicks today; portals, Meta, walk-ins and the REST API from M4/M5).
import { z } from 'zod';

export const CAPTURE_INTENTS = ['buy', 'rent', 'lease', 'invest', 'sell', 'let_out'] as const;
export const CAPTURE_KINDS = ['enquiry', 'visit_request', 'callback', 'whatsapp_click', 'call_click', 'owner_listing', 'walk_in'] as const;
export const CONSENT_PURPOSES = ['data_processing', 'marketing', 'transactional', 'calls', 'whatsapp', 'sms', 'email', 'ads_matching'] as const;

export type CaptureKind = (typeof CAPTURE_KINDS)[number];
export type CaptureIntent = (typeof CAPTURE_INTENTS)[number];

export const utmSchema = z
  .object({
    utmSource: z.string().max(200).optional(),
    utmMedium: z.string().max(200).optional(),
    utmCampaign: z.string().max(200).optional(),
    utmTerm: z.string().max(200).optional(),
    utmContent: z.string().max(200).optional(),
    gclid: z.string().max(300).optional(),
    fbclid: z.string().max(300).optional(),
    landingPage: z.string().max(2000).optional(),
    referrer: z.string().max(2000).optional(),
    at: z.string().max(40).optional(),
  })
  .partial();
export type TouchInput = z.infer<typeof utmSchema>;

export const captureSchema = z.object({
  orgId: z.uuid(),
  /** lead_sources.key, e.g. website, whatsapp, 99acres. Unknown keys are created on first use. */
  source: z.string().min(2).max(60),
  sourceDetail: z.string().max(200).optional(),
  kind: z.enum(CAPTURE_KINDS).default('enquiry'),
  listingId: z.uuid().optional(),
  name: z.string().trim().min(2, 'Please enter your name').max(120),
  phone: z.string().trim().min(8, 'Please enter a valid mobile number').max(20),
  email: z.email().max(200).optional().or(z.literal('').transform(() => undefined)),
  message: z.string().trim().max(2000).optional(),
  intent: z.enum(CAPTURE_INTENTS).optional(),
  /** ISO date + slot label, e.g. { date: '2026-12-13', slot: 'morning' } */
  visitSlot: z
    .object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), slot: z.enum(['morning', 'afternoon', 'evening', 'custom']), note: z.string().max(200).optional() })
    .optional(),
  utm: utmSchema.optional(),
  firstTouch: utmSchema.optional(),
  lastTouch: utmSchema.optional(),
  landingPage: z.string().max(2000).optional(),
  referrer: z.string().max(2000).optional(),
  ip: z.string().max(64).optional(),
  userAgent: z.string().max(500).optional(),
  externalId: z.string().max(200).optional(),
  /** Campaign when already known (tracking number, email or short code). Else resolved from utm_campaign = campaign code. */
  campaignId: z.uuid().optional(),
  /** Consent source label; defaults to website_form:{kind}. CRM manual add passes e.g. crm_manual:walk_in. */
  consentSource: z.string().max(80).optional(),
  /** Explicit requirement (walk-in chips, front desk). Fields given here win over what the listing implies. */
  requirement: z
    .object({
      segment: z.enum(['residential', 'commercial']).optional(),
      propertyTypes: z.array(z.string().max(40)).max(10).optional(),
      bhkMin: z.number().int().min(0).max(10).nullable().optional(),
      bhkMax: z.number().int().min(0).max(10).nullable().optional(),
      budgetMinPaise: z.number().int().nonnegative().nullable().optional(),
      budgetMaxPaise: z.number().int().nonnegative().nullable().optional(),
      rentMaxPaise: z.number().int().nonnegative().nullable().optional(),
      microMarketIds: z.array(z.uuid()).max(20).optional(),
    })
    .optional(),
  /** Toast the assigned owner from captureLead (default). Walk-ins send their own, richer toast. */
  notifyOwner: z.boolean().default(true),
  consent: z.object({
    purposes: z.array(z.enum(CONSENT_PURPOSES)).default(['data_processing', 'transactional']),
    noticeVersion: z.string().max(40).default('site-v1'),
    text: z.string().max(1000).optional(),
    pageUrl: z.string().max(2000).optional(),
  }),
});
export type CaptureInput = z.input<typeof captureSchema>;
export type CaptureParsed = z.output<typeof captureSchema>;

export interface CaptureResult {
  leadId: string;
  leadCode: string;
  contactId: string;
  isNew: boolean;
  reEngaged: boolean;
  ownerUserId: string | null;
  ms: number;
}

/** Last 10 digits of an Indian mobile, used for dedupe. Returns null when not plausible. */
export function phoneKey(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  const ten = digits.length >= 10 ? digits.slice(-10) : null;
  if (!ten) return null;
  if (digits.length > 12) return null;
  if (digits.length === 11 && !digits.startsWith('0')) return null;
  if (digits.length === 12 && !digits.startsWith('91')) return null;
  return ten;
}

/** E.164 for an Indian number, or null. */
export function toE164(input: string): string | null {
  const key = phoneKey(input);
  return key ? `+91${key}` : null;
}

/** Valid Indian mobile: 10 digits starting 6 to 9. */
export function isIndianMobile(input: string): boolean {
  const key = phoneKey(input);
  return !!key && /^[6-9]\d{9}$/.test(key);
}
