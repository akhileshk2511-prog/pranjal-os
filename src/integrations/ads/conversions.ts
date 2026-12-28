// Closed-loop ads: send CRM milestones back to Meta (Conversions API) and Google (offline conversions).
// Used by M11 workflows. PII is normalised and SHA-256 hashed before it leaves the server, and only
// for contacts with the ads_matching consent purpose (the caller checks consent).
import { graphBase } from '@/integrations/meta/graph';
import { createHash } from 'node:crypto';
import { isLive } from './live';

export const sha256 = (v: string): string => createHash('sha256').update(v.trim().toLowerCase(), 'utf8').digest('hex');
export const normPhoneForAds = (phone: string): string => phone.replace(/\D/g, '').replace(/^0+/, '').replace(/^(?=\d{10}$)/, '91');

export interface ConversionInput {
  eventName: 'Lead' | 'QualifiedLead' | 'SiteVisit' | 'Purchase' | string;
  eventId: string; // dedupe key, e.g. lead id + stage
  eventTime: Date;
  phone?: string | null;
  email?: string | null;
  valuePaise?: number | null;
  fbclid?: string | null;
  gclid?: string | null;
  metaLeadId?: string | null;
}

export interface ConversionResult {
  ok: boolean;
  mode: 'mock' | 'live';
  payload: Record<string, unknown>;
  error?: string;
}

export function buildMetaCapiPayload(c: ConversionInput): Record<string, unknown> {
  return {
    data: [
      {
        event_name: c.eventName,
        event_time: Math.floor(c.eventTime.getTime() / 1000),
        event_id: c.eventId,
        action_source: 'system_generated',
        user_data: {
          ph: c.phone ? [sha256(normPhoneForAds(c.phone))] : undefined,
          em: c.email ? [sha256(c.email)] : undefined,
          lead_id: c.metaLeadId ?? undefined,
          fbc: c.fbclid ? `fb.1.${c.eventTime.getTime()}.${c.fbclid}` : undefined,
        },
        custom_data: c.valuePaise ? { currency: 'INR', value: c.valuePaise / 100 } : undefined,
      },
    ],
  };
}

export async function sendMetaConversion(c: ConversionInput): Promise<ConversionResult> {
  const payload = buildMetaCapiPayload(c);
  if (!isLive('META_PIXEL_ID', 'META_CAPI_TOKEN')) {
    console.info('[ads:mock] Meta CAPI', c.eventName, c.eventId);
    return { ok: true, mode: 'mock', payload };
  }
  const res = await fetch(`${graphBase()}/${process.env.META_PIXEL_ID}/events?access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN!)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, mode: 'live', payload, error: res.ok ? undefined : `HTTP ${res.status}` };
}

export function buildGoogleOfflinePayload(c: ConversionInput, conversionAction: string): Record<string, unknown> {
  return {
    conversions: [
      {
        conversionAction,
        conversionDateTime: c.eventTime.toISOString().replace('T', ' ').replace(/\.\d+Z$/, '+00:00'),
        gclid: c.gclid ?? undefined,
        userIdentifiers: [c.phone ? { hashedPhoneNumber: sha256(`+${normPhoneForAds(c.phone)}`) } : null, c.email ? { hashedEmail: sha256(c.email) } : null].filter(Boolean),
        conversionValue: c.valuePaise ? c.valuePaise / 100 : undefined,
        currencyCode: 'INR',
        orderId: c.eventId,
      },
    ],
    partialFailure: true,
  };
}

export async function sendGoogleOfflineConversion(c: ConversionInput, conversionAction = 'customers/0/conversionActions/0'): Promise<ConversionResult> {
  const payload = buildGoogleOfflinePayload(c, conversionAction);
  if (!isLive('GOOGLE_ADS_DEVELOPER_TOKEN', 'GOOGLE_ADS_CUSTOMER_ID', 'GOOGLE_ADS_ACCESS_TOKEN')) {
    console.info('[ads:mock] Google offline conversion', c.eventName, c.eventId);
    return { ok: true, mode: 'mock', payload };
  }
  const res = await fetch(`https://googleads.googleapis.com/v18/customers/${process.env.GOOGLE_ADS_CUSTOMER_ID}:uploadClickConversions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'developer-token': process.env.GOOGLE_ADS_DEVELOPER_TOKEN!, authorization: `Bearer ${process.env.GOOGLE_ADS_ACCESS_TOKEN}` },
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, mode: 'live', payload, error: res.ok ? undefined : `HTTP ${res.status}` };
}
