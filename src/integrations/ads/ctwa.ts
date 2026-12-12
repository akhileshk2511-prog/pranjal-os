// Click-to-WhatsApp ads. When someone taps a Meta ad that opens WhatsApp, the first inbound message
// carries a `referral` object. M7's WhatsApp webhook calls parseCtwaMessage on every inbound message.
import type { NormalizedLead } from '@/integrations/portals/types';

export interface WaReferral {
  source_url?: string;
  source_type?: 'ad' | 'post';
  source_id?: string;
  headline?: string;
  body?: string;
  ctwa_clid?: string;
}
export interface WaInboundMessage {
  id: string;
  from: string; // E.164 without +
  timestamp?: string;
  type: string;
  text?: { body: string };
  referral?: WaReferral;
}
export interface WaContact {
  profile?: { name?: string };
  wa_id: string;
}

export function isCtwa(m: WaInboundMessage): boolean {
  return m.referral?.source_type === 'ad' || !!m.referral?.ctwa_clid;
}

export function parseCtwaMessage(m: WaInboundMessage, contact?: WaContact): NormalizedLead {
  const r = m.referral ?? {};
  return {
    externalId: m.id,
    name: contact?.profile?.name && contact.profile.name.length >= 2 ? contact.profile.name : 'WhatsApp lead',
    phone: `+${m.from.replace(/^\+/, '')}`,
    message: m.text?.body,
    hints: {},
    subSource: r.headline ? `Ad: ${r.headline}` : 'Click-to-WhatsApp ad',
    adId: r.source_id,
    utm: { utmSource: 'facebook', utmMedium: 'ctwa', utmContent: r.headline, landingPage: r.source_url, fbclid: r.ctwa_clid },
  };
}

export function ctwaFixture(o: { id: string; name: string; phone10: string }): { message: WaInboundMessage; contact: WaContact } {
  return {
    message: {
      id: o.id,
      from: `91${o.phone10}`,
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: 'text',
      text: { body: 'Hi, I saw your ad for 2 BHK in Oshiwara. Is it available? (sample)' },
      referral: { source_type: 'ad', source_id: 'mock_ad_ctwa_5', headline: '2 BHK Oshiwara rentals (sample)', source_url: 'https://fb.me/sample', ctwa_clid: 'sample-ctwa-clid' },
    },
    contact: { profile: { name: o.name }, wa_id: `91${o.phone10}` },
  };
}
