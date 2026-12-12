// Google Ads offline (click) conversions and Customer Match adapter. Mock by default; real calls only with
// LIVE_MODE=true plus GOOGLE_ADS_DEVELOPER_TOKEN, GOOGLE_ADS_CUSTOMER_ID and GOOGLE_ADS_ACCESS_TOKEN.
// Identifiers arrive already normalised and SHA-256 hashed.
import { buildGoogleOfflinePayload, type ConversionInput } from '@/integrations/ads/conversions';
import { isLive } from '@/integrations/ads/live';
import { mockMatched, type AudienceUploadResult, type DeliveryResult } from '@/integrations/meta-capi';

export interface GoogleHashedMember {
  /** sha256 of +E.164 (Google keeps the plus). */
  hashedPhoneNumber?: string;
  hashedEmail?: string;
}

const API = 'https://googleads.googleapis.com/v18';
const live = () => isLive('GOOGLE_ADS_DEVELOPER_TOKEN', 'GOOGLE_ADS_CUSTOMER_ID', 'GOOGLE_ADS_ACCESS_TOKEN');
const headers = () => ({
  'content-type': 'application/json',
  'developer-token': process.env.GOOGLE_ADS_DEVELOPER_TOKEN ?? '',
  authorization: `Bearer ${process.env.GOOGLE_ADS_ACCESS_TOKEN ?? ''}`,
});

/** Conversion action resource per CRM event. Placeholders until the account's real actions are mapped. */
export function conversionActionFor(eventName: string): string {
  const customer = process.env.GOOGLE_ADS_CUSTOMER_ID ?? '0';
  const key = `GOOGLE_ADS_ACTION_${eventName.toUpperCase()}`;
  return `customers/${customer}/conversionActions/${process.env[key] ?? '0'}`;
}

export const googleAds = {
  name: 'google' as const,
  isLive: live,

  buildPayload(c: ConversionInput, eventName: string): Record<string, unknown> {
    return buildGoogleOfflinePayload(c, conversionActionFor(eventName));
  },

  /** Sends a payload built by buildPayload (hashed identifiers only). */
  async sendPayload(payload: Record<string, unknown>, eventId: string): Promise<DeliveryResult> {
    if (!live()) return { ok: true, mode: 'mock', response: { results: [{ orderId: eventId }] } };
    try {
      const res = await fetch(`${API}/customers/${process.env.GOOGLE_ADS_CUSTOMER_ID}:uploadClickConversions`, { method: 'POST', headers: headers(), body: JSON.stringify(payload) });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const partial = body.partialFailureError as { message?: string } | undefined;
      return { ok: res.ok && !partial, mode: 'live', response: body, error: !res.ok ? `HTTP ${res.status}` : partial?.message };
    } catch (e) {
      return { ok: false, mode: 'live', response: {}, error: e instanceof Error ? e.message : 'Network error' };
    }
  },

  async uploadCustomerMatch(name: string, externalId: string | null, members: GoogleHashedMember[]): Promise<AudienceUploadResult> {
    if (!live()) {
      const m = members.map((x) => ({ ph: x.hashedPhoneNumber, em: x.hashedEmail }));
      return { ok: true, mode: 'mock', response: { received: members.length }, externalAudienceId: externalId ?? `mock_google_list_${Date.now().toString(36)}`, uploaded: members.length, matched: mockMatched(m) };
    }
    // Live Customer Match needs an offline user data job; kept as a documented stub until the account is approved.
    return { ok: false, mode: 'live', response: {}, error: `Customer Match upload for "${name}" needs an approved Google Ads account`, externalAudienceId: externalId ?? '', uploaded: 0, matched: 0 };
  },
};
