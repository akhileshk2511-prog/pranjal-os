// Pure helpers for the ingest pipeline: turn a stored inbound event payload into a NormalizedLead and then into
// captureLead() input. No database access, so every branch is unit-testable with fixtures.
import { createHash } from 'node:crypto';
import {
  isCtwa, mapMetaLead, parseCtwaMessage, parseGoogleLead,
  type GoogleLeadWebhook, type MetaFormMapping, type MetaLead, type WaContact, type WaInboundMessage,
} from '@/integrations/ads';
import { parseLeadEmail, type InboundEmail } from '@/integrations/inbound-email';
import { PORTAL_SPECS, isPortalKey, parsePortalPayload, type NormalizedLead } from '@/integrations/portals';
import type { CaptureInput } from '@/modules/leads/capture-schema';
import { PROVIDER_BY_KEY, type ProviderKey } from './providers';

/** Routing context saved with the event by the webhook route (things only the route knows). */
export interface EventContext {
  campaignId?: string | null;
  sourceKey?: string | null;
  trackingEmailId?: string | null;
}

/** Stored payload shapes per provider (inbound_events.payload). */
export type StoredPayload =
  | { kind: 'portal'; body: unknown; ctx?: EventContext }
  | { kind: 'email'; email: InboundEmail; ctx?: EventContext }
  | { kind: 'meta'; change: MetaLeadgenChange; ctx?: EventContext }
  | { kind: 'google'; body: GoogleLeadWebhook; ctx?: EventContext }
  | { kind: 'ctwa'; message: WaInboundMessage; contact?: WaContact; ctx?: EventContext };

/** One entry[].changes[].value of a Meta "leadgen" webhook. mock_lead is only honoured outside live mode. */
export interface MetaLeadgenChange {
  leadgen_id: string;
  form_id?: string;
  page_id?: string;
  ad_id?: string;
  created_time?: number;
  mock_lead?: MetaLead;
}

export type NormalizeOutcome =
  | { status: 'ok'; lead: NormalizedLead; mapping?: MetaFormMapping | null; sourceKey?: string }
  | { status: 'ignored'; reason: string }
  | { status: 'failed'; error: string };

export const bodyHash = (raw: string): string => 'sha:' + createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 40);

/** Meta leadgen changes from a webhook body. Non-leadgen fields are skipped. */
export function metaChanges(body: unknown): MetaLeadgenChange[] {
  const out: MetaLeadgenChange[] = [];
  const entries = (body as { entry?: { changes?: { field?: string; value?: MetaLeadgenChange }[] }[] } | null)?.entry ?? [];
  for (const e of entries) for (const c of e.changes ?? []) if (c.field === 'leadgen' && c.value?.leadgen_id) out.push(c.value);
  return out;
}

export interface NormalizeDeps {
  /** Meta: fetch a lead by leadgen id (Graph API in live mode, mock store otherwise). */
  fetchMetaLead: (id: string) => Promise<MetaLead | null>;
  metaMappings: Record<string, MetaFormMapping>;
  live: boolean;
}

export async function normalizeEvent(provider: ProviderKey, p: StoredPayload, deps: NormalizeDeps): Promise<NormalizeOutcome> {
  switch (p.kind) {
    case 'portal': {
      if (!isPortalKey(provider)) return { status: 'failed', error: `Not a portal: ${provider}` };
      const r = parsePortalPayload(provider, p.body);
      return r.ok ? { status: 'ok', lead: r.lead } : { status: 'failed', error: r.error };
    }
    case 'email': {
      const r = parseLeadEmail(p.email);
      if (!r.ok) return { status: 'failed', error: r.error };
      return { status: 'ok', lead: { ...r.lead, subSource: `Email to ${p.email.to}`.slice(0, 200) }, sourceKey: r.portal ? PORTAL_SPECS[r.portal].sourceKey : undefined };
    }
    case 'google': {
      const r = parseGoogleLead(p.body);
      return r.ok ? { status: 'ok', lead: r.lead } : { status: 'failed', error: r.error };
    }
    case 'ctwa': {
      if (!isCtwa(p.message)) return { status: 'ignored', reason: 'Not a click-to-WhatsApp message (no ad referral)' };
      return { status: 'ok', lead: parseCtwaMessage(p.message, p.contact) };
    }
    case 'meta': {
      const ch = p.change;
      const mapping = ch.form_id ? deps.metaMappings[ch.form_id] ?? null : null;
      if (mapping && !mapping.enabled) return { status: 'ignored', reason: `Form ${mapping.formName} is switched off` };
      const lead = (!deps.live ? ch.mock_lead : undefined) ?? (await deps.fetchMetaLead(ch.leadgen_id));
      if (!lead) return { status: 'failed', error: `Meta lead ${ch.leadgen_id} could not be fetched` };
      const finalMapping = mapping ?? (lead.form_id ? deps.metaMappings[lead.form_id] ?? null : null);
      if (finalMapping && !finalMapping.enabled) return { status: 'ignored', reason: `Form ${finalMapping.formName} is switched off` };
      const n = mapMetaLead(lead, finalMapping);
      if (!n.phone) return { status: 'failed', error: 'Meta lead has no phone number (check the field mapping)' };
      return { status: 'ok', lead: n, mapping: finalMapping };
    }
  }
}

const EMAIL_RX = /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i;

/** Hints the agent should see, appended to the enquiry message. */
export function hintLines(l: NormalizedLead): string[] {
  const h = l.hints;
  return [
    h.listingRef && `Listing ref: ${h.listingRef}`,
    h.project && `Project: ${h.project}`,
    h.locality && `Locality: ${h.locality}`,
    h.bhk && `BHK: ${h.bhk}`,
    h.budget && `Budget: ${h.budget}`,
    h.city && `City: ${h.city}`,
  ].filter((x): x is string => !!x);
}

export interface CaptureBuild {
  orgId: string;
  provider: ProviderKey;
  lead: NormalizedLead;
  sourceKey?: string | null;
  campaignId?: string | null;
  listingId?: string | null;
  intent?: CaptureInput['intent'];
}

/** captureLead() input for a normalised lead. */
export function toCaptureInput(b: CaptureBuild): CaptureInput {
  const info = PROVIDER_BY_KEY[b.provider];
  const msg = [b.lead.message?.trim(), ...hintLines(b.lead)].filter(Boolean).join('\n').slice(0, 2000);
  return {
    orgId: b.orgId,
    source: b.sourceKey || info.sourceKey,
    sourceDetail: b.lead.subSource?.slice(0, 200),
    kind: 'enquiry',
    listingId: b.listingId ?? undefined,
    name: b.lead.name.trim().slice(0, 120),
    phone: b.lead.phone.trim().slice(0, 20),
    email: b.lead.email && EMAIL_RX.test(b.lead.email.trim()) ? b.lead.email.trim() : undefined,
    message: msg || undefined,
    intent: b.intent ?? b.lead.intent,
    utm: b.lead.utm,
    externalId: b.lead.externalId.slice(0, 200),
    campaignId: b.campaignId ?? undefined,
    consentSource: `${info.kind}:${b.provider}`,
    consent: {
      purposes: ['data_processing', 'transactional', 'calls'],
      noticeVersion: `${b.provider}-v1`,
      text: `Enquiry submitted on ${info.name}, which shares it with the advertiser for a callback.`,
    },
  };
}
