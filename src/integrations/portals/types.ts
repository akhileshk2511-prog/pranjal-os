// Shared shapes for every inbound lead adapter (portals, inbound email, Meta, Google, click-to-WhatsApp).
import type { TouchInput } from '@/modules/leads/capture-schema';

export type PortalKey =
  | '99acres'
  | 'magicbricks'
  | 'housing'
  | 'nobroker'
  | 'squareyards'
  | 'makaan'
  | 'commonfloor'
  | 'sulekha'
  | 'quikr';

export type LeadIntent = 'buy' | 'rent' | 'lease' | 'invest' | 'sell' | 'let_out';

/** One lead, normalised from any provider payload. Feeds captureLead(). */
export interface NormalizedLead {
  /** Provider's own id for the enquiry. Used as the idempotency key. */
  externalId: string;
  name: string;
  phone: string;
  email?: string;
  message?: string;
  intent?: LeadIntent;
  /** Free text hints we keep on the enquiry for the agent. */
  hints: {
    listingRef?: string;
    project?: string;
    locality?: string;
    bhk?: string;
    budget?: string;
    city?: string;
  };
  subSource?: string;
  /** Meta or Google form id, portal account id. Used to resolve the campaign. */
  formId?: string;
  adId?: string;
  utm?: TouchInput;
  receivedAt?: string;
}

export type ParseResult = { ok: true; lead: NormalizedLead } | { ok: false; error: string };
