// Registry of inbound lead providers handled by the lead-sources module. Pure data: safe on client and server.
import { PORTAL_SPECS } from '@/integrations/portals/specs';
import type { PortalKey } from '@/integrations/portals/types';

export type ProviderKind = 'portal' | 'ads' | 'email' | 'whatsapp';
export type ProviderDomain = 'portal' | 'meta_ads' | 'google_ads' | 'email' | 'whatsapp';
export type ProviderKey = PortalKey | 'meta' | 'google' | 'ctwa' | 'email';

export interface ProviderInfo {
  key: ProviderKey;
  name: string;
  kind: ProviderKind;
  domain: ProviderDomain;
  /** lead_sources.key the lead lands under by default. */
  sourceKey: string;
  /** Webhook path relative to the site origin, or null when another module receives it. */
  webhookPath: string | null;
  /** How a push proves it is genuine. */
  verify: string;
  blurb: string;
}

const portalInfo = (k: PortalKey): ProviderInfo => {
  const s = PORTAL_SPECS[k];
  return {
    key: k,
    name: s.name,
    kind: 'portal',
    domain: 'portal',
    sourceKey: s.sourceKey,
    webhookPath: `/api/webhooks/portals/${k}`,
    verify: s.verify === 'hmac' ? `HMAC SHA-256 of the body in ${s.header}` : `Shared key in ${s.header} or ?token=`,
    blurb: s.syndication === 'feed' ? 'Lead push webhook plus listing feed export.' : 'Lead push webhook. Listings are posted by copy and paste.',
  };
};

export const PROVIDERS: ProviderInfo[] = [
  ...(Object.keys(PORTAL_SPECS) as PortalKey[]).map(portalInfo),
  {
    key: 'meta', name: 'Meta Lead Ads', kind: 'ads', domain: 'meta_ads', sourceKey: 'meta_lead_ads',
    webhookPath: '/api/webhooks/meta', verify: 'X-Hub-Signature-256 with the app secret',
    blurb: 'Facebook and Instagram instant forms. Map each form to a campaign, source and project.',
  },
  {
    key: 'google', name: 'Google lead forms', kind: 'ads', domain: 'google_ads', sourceKey: 'google_ads',
    webhookPath: '/api/webhooks/google-leads', verify: 'google_key in the body',
    blurb: 'Google Ads lead form assets push each lead to a webhook.',
  },
  {
    key: 'ctwa', name: 'Click-to-WhatsApp ads', kind: 'whatsapp', domain: 'whatsapp', sourceKey: 'click_to_whatsapp',
    webhookPath: '/api/webhooks/ctwa', verify: 'X-Hub-Signature-256 with the app secret',
    blurb: 'First message from a Meta ad that opens WhatsApp. The WhatsApp inbox forwards these here.',
  },
  {
    key: 'email', name: 'Inbound lead email', kind: 'email', domain: 'email', sourceKey: 'email',
    webhookPath: '/api/webhooks/inbound-email', verify: 'Shared key in x-api-key',
    blurb: 'Portal lead emails sent to a campaign tracking address are parsed into leads.',
  },
];

export const PROVIDER_BY_KEY = Object.fromEntries(PROVIDERS.map((p) => [p.key, p])) as Record<ProviderKey, ProviderInfo>;

export function isProviderKey(v: string): v is ProviderKey {
  return v in PROVIDER_BY_KEY;
}
