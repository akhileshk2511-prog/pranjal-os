// Meta Conversions API and Custom Audiences adapter. Mock by default; real calls only with LIVE_MODE=true
// plus META_PIXEL_ID / META_CAPI_TOKEN (events) or META_AD_ACCOUNT_ID / META_ADS_TOKEN (audiences).
// Identifiers arrive already normalised and SHA-256 hashed: nothing readable leaves the server.
import { graphBase } from '@/integrations/meta/graph';
import { buildMetaCapiPayload, type ConversionInput } from '@/integrations/ads/conversions';
import { isLive } from '@/integrations/ads/live';

export interface DeliveryResult {
  ok: boolean;
  mode: 'mock' | 'live';
  /** Provider response summary, e.g. events_received or a trace id. */
  response: Record<string, unknown>;
  error?: string;
}

export interface AudienceUploadResult extends DeliveryResult {
  externalAudienceId: string;
  uploaded: number;
  matched: number;
}

export interface HashedMember {
  /** sha256 of E.164 digits without the plus (Meta format). */
  ph?: string;
  /** sha256 of the trimmed lowercase email. */
  em?: string;
}

/** Deterministic mock match rate (about 6 in 10) so screens and tests are stable. */
export function mockMatched(members: { ph?: string; em?: string }[]): number {
  return members.filter((m) => {
    const h = m.ph ?? m.em ?? '';
    return h.length > 0 && parseInt(h.slice(0, 2), 16) % 10 < 6;
  }).length;
}

const GRAPH = graphBase();

export const metaCapi = {
  name: 'meta' as const,
  isLive: () => isLive('META_PIXEL_ID', 'META_CAPI_TOKEN'),

  buildPayload(c: ConversionInput): Record<string, unknown> {
    return buildMetaCapiPayload(c);
  },

  /** Sends a payload built by buildPayload (hashed identifiers only). */
  async sendPayload(payload: Record<string, unknown>, eventId: string): Promise<DeliveryResult> {
    if (!this.isLive()) return { ok: true, mode: 'mock', response: { events_received: 1, fbtrace_id: `mock_${eventId.slice(0, 24)}` } };
    try {
      const res = await fetch(`${GRAPH}/${process.env.META_PIXEL_ID}/events?access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN!)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: res.ok, mode: 'live', response: body, error: res.ok ? undefined : `HTTP ${res.status}` };
    } catch (e) {
      return { ok: false, mode: 'live', response: {}, error: e instanceof Error ? e.message : 'Network error' };
    }
  },

  async uploadAudience(name: string, externalId: string | null, members: HashedMember[]): Promise<AudienceUploadResult> {
    if (!isLive('META_AD_ACCOUNT_ID', 'META_ADS_TOKEN')) {
      return { ok: true, mode: 'mock', response: { num_received: members.length }, externalAudienceId: externalId ?? `mock_meta_aud_${Date.now().toString(36)}`, uploaded: members.length, matched: mockMatched(members) };
    }
    const token = encodeURIComponent(process.env.META_ADS_TOKEN!);
    try {
      let id = externalId;
      if (!id) {
        const r = await fetch(`${GRAPH}/act_${process.env.META_AD_ACCOUNT_ID}/customaudiences?access_token=${token}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name, subtype: 'CUSTOM', customer_file_source: 'USER_PROVIDED_ONLY' }),
        });
        const b = (await r.json()) as { id?: string };
        if (!r.ok || !b.id) return { ok: false, mode: 'live', response: b, error: `HTTP ${r.status}`, externalAudienceId: '', uploaded: 0, matched: 0 };
        id = b.id;
      }
      const data = members.map((m) => [m.ph ?? '', m.em ?? '']);
      const r = await fetch(`${GRAPH}/${id}/users?access_token=${token}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ payload: { schema: ['PHONE', 'EMAIL'], data } }),
      });
      const b = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: r.ok, mode: 'live', response: b, error: r.ok ? undefined : `HTTP ${r.status}`, externalAudienceId: id, uploaded: members.length, matched: Number(b.num_received ?? 0) };
    } catch (e) {
      return { ok: false, mode: 'live', response: {}, error: e instanceof Error ? e.message : 'Network error', externalAudienceId: externalId ?? '', uploaded: 0, matched: 0 };
    }
  },
};
