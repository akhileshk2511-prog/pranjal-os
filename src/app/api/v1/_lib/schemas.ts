// Zod contracts for the public REST API v1. The OpenAPI document is generated from these, so they are the one
// source of truth for validation and docs.
import { z } from 'zod';
import { CAPTURE_INTENTS, CONSENT_PURPOSES, isIndianMobile } from '@/modules/leads/capture-schema';

const utmFields = {
  utm_source: z.string().max(200).optional(),
  utm_medium: z.string().max(200).optional(),
  utm_campaign: z.string().max(200).optional().describe('Campaign code. Leads are attributed to the campaign with this code.'),
  utm_term: z.string().max(200).optional(),
  utm_content: z.string().max(200).optional(),
  gclid: z.string().max(300).optional(),
  fbclid: z.string().max(300).optional(),
  landing_page: z.string().max(2000).optional(),
  referrer: z.string().max(2000).optional(),
};

export const createLeadBody = z
  .object({
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().refine(isIndianMobile, 'Send a 10 digit Indian mobile number').describe('Indian mobile, with or without +91'),
    email: z.email().max(200).optional(),
    message: z.string().trim().max(2000).optional(),
    intent: z.enum(CAPTURE_INTENTS).optional(),
    source: z.string().regex(/^[a-z0-9_]{2,60}$/).default('api').describe('Lead source key, for example api, website, partner_crm'),
    source_detail: z.string().max(200).optional(),
    listing_code: z.string().regex(/^PP-[A-Z]-\d+$/i).optional().describe('Listing the enquiry is about, for example PP-R-1042'),
    external_id: z.string().max(200).optional().describe('Your own id for this lead; repeated ids are de-duplicated'),
    ...utmFields,
    consent: z.object({
      text: z.string().min(5).max(1000).describe('The consent wording the person agreed to'),
      purposes: z.array(z.enum(CONSENT_PURPOSES)).default(['data_processing', 'transactional']),
    }),
  })
;

export const createLeadResponse = z
  .object({
    lead_code: z.string(),
    lead_id: z.uuid(),
    is_new: z.boolean(),
    re_engaged: z.boolean(),
    owner_assigned: z.boolean(),
    campaign_code: z.string().nullable(),
  })
;

export const leadView = z
  .object({
    code: z.string(),
    status: z.string(),
    stage: z.string(),
    intent: z.string(),
    source: z.string(),
    campaign_code: z.string().nullable(),
    owner: z.string().nullable(),
    contact: z.object({ name: z.string(), phone_masked: z.string().nullable() }),
    created_at: z.string(),
  })
;

export const listingsQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  per_page: z.coerce.number().int().min(1).max(100).default(20),
  type: z.enum(['rent', 'sale', 'lease']).optional(),
  updated_since: z.iso.datetime().optional(),
});

export const listingView = z
  .object({
    code: z.string(),
    title: z.string(),
    status: z.string(),
    listing_type: z.string(),
    property_type: z.string(),
    bhk: z.number().nullable(),
    carpet_sqft: z.number().nullable(),
    price_inr: z.number().nullable(),
    rent_inr_monthly: z.number().nullable(),
    locality: z.string(),
    url: z.string(),
    published_at: z.string().nullable(),
  })
;

export const listingsResponse = z
  .object({ data: z.array(listingView), page: z.number(), per_page: z.number(), total: z.number() })
;

export const formBody = z
  .object({
    name: z.string().trim().min(2, 'Please enter your name').max(120),
    phone: z.string().trim().refine(isIndianMobile, 'Please enter a 10 digit Indian mobile number'),
    email: z.union([z.literal(''), z.email('Please check the email address')]).optional(),
    message: z.string().trim().max(1500).optional(),
    consent: z.literal(true, { message: 'Please agree so we can contact you' }),
    company_website: z.string().max(200).optional().describe('Honeypot. Leave empty.'),
    page_url: z.string().max(2000).optional(),
    ...utmFields,
  })
;

export const errorBody = z
  .object({ error: z.object({ code: z.string(), message: z.string(), fields: z.record(z.string(), z.string()).optional() }) })
;

export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const k = i.path.join('.') || '_';
    if (!out[k]) out[k] = i.message;
  }
  return out;
}

export function touchFrom(b: Partial<Record<keyof typeof utmFields, string | undefined>>) {
  return {
    utmSource: b.utm_source,
    utmMedium: b.utm_medium,
    utmCampaign: b.utm_campaign,
    utmTerm: b.utm_term,
    utmContent: b.utm_content,
    gclid: b.gclid,
    fbclid: b.fbclid,
    landingPage: b.landing_page,
    referrer: b.referrer,
  };
}
