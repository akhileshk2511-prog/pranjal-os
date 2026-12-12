// Meta WhatsApp Cloud API shapes: webhook parsing and send payloads. Gupshup, Interakt, AiSensy, Wati and
// Gallabox all forward Meta's webhook body (some wrapped), so this parser is shared by every adapter and the mock.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { WaDeliveryStatus, WaEvent, WaInboundEvent, WaMediaKind, WaReferral, WhatsAppProviderKey } from './types';

export const GRAPH_VERSION = 'v21.0';

interface CloudMessage {
  id: string;
  from: string;
  timestamp?: string;
  type: string;
  text?: { body: string };
  image?: CloudMedia;
  document?: CloudMedia & { filename?: string };
  video?: CloudMedia;
  audio?: CloudMedia;
  button?: { text?: string; payload?: string };
  interactive?: { button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  referral?: WaReferral;
}
interface CloudMedia {
  id?: string;
  link?: string;
  mime_type?: string;
  caption?: string;
}
interface CloudStatus {
  id: string;
  status: string;
  timestamp?: string;
  recipient_id?: string;
  errors?: { code?: number; title?: string; message?: string }[];
}
interface CloudValue {
  metadata?: { display_phone_number?: string; phone_number_id?: string };
  contacts?: { wa_id: string; profile?: { name?: string } }[];
  messages?: CloudMessage[];
  statuses?: CloudStatus[];
}
export interface CloudWebhookBody {
  object?: string;
  entry?: { id?: string; changes?: { field?: string; value?: CloudValue }[] }[];
}

const plus = (n: string): string => `+${n.replace(/^\+/, '').replace(/\D/g, '')}`;
const iso = (ts: string | undefined): string => (ts && /^\d+$/.test(ts) ? new Date(Number(ts) * 1000).toISOString() : new Date().toISOString());
const STATUS: Record<string, WaDeliveryStatus> = { sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed' };

function inbound(m: CloudMessage, v: CloudValue, provider: WhatsAppProviderKey, orgId?: string): WaInboundEvent {
  const contact = v.contacts?.find((c) => c.wa_id === m.from) ?? v.contacts?.[0];
  const base: WaInboundEvent = {
    type: 'message',
    provider,
    ...(orgId ? { orgId } : {}),
    externalId: m.id,
    from: plus(m.from),
    ...(v.metadata?.display_phone_number ? { to: plus(v.metadata.display_phone_number) } : {}),
    ...(contact?.profile?.name ? { profileName: contact.profile.name } : {}),
    at: iso(m.timestamp),
    kind: 'unknown',
    ...(m.referral ? { referral: m.referral } : {}),
    raw: m as unknown as Record<string, unknown>,
  };
  const media = (k: WaMediaKind, x?: CloudMedia & { filename?: string }): WaInboundEvent => ({
    ...base,
    kind: k,
    ...(x?.caption ? { text: x.caption } : {}),
    media: { mediaId: x?.id, url: x?.link, mime: x?.mime_type, caption: x?.caption, filename: x?.filename },
  });
  switch (m.type) {
    case 'text':
      return { ...base, kind: 'text', text: m.text?.body ?? '' };
    case 'image':
    case 'document':
    case 'video':
    case 'audio':
      return media(m.type, m[m.type]);
    case 'button':
      return { ...base, kind: 'button', text: m.button?.text ?? m.button?.payload ?? '' };
    case 'interactive': {
      const r = m.interactive?.button_reply ?? m.interactive?.list_reply;
      return { ...base, kind: 'interactive', text: r?.title ?? '' };
    }
    case 'location': {
      const l = m.location;
      return { ...base, kind: 'location', text: l ? `Location: ${l.name ?? ''} ${l.address ?? ''} (${l.latitude}, ${l.longitude})`.replace(/\s+/g, ' ').trim() : 'Location' };
    }
    default:
      return { ...base, kind: 'unknown', text: m.text?.body ?? `[${m.type} message]` };
  }
}

/** Parse a Cloud API webhook body (messages, statuses, CTWA referrals) into normalised events. */
export function parseCloudWebhook(body: unknown, provider: WhatsAppProviderKey, orgId?: string): WaEvent[] {
  const b = (body ?? {}) as CloudWebhookBody;
  const out: WaEvent[] = [];
  for (const e of b.entry ?? []) {
    for (const c of e.changes ?? []) {
      if (c.field && c.field !== 'messages') continue;
      const v = c.value ?? {};
      for (const m of v.messages ?? []) out.push(inbound(m, v, provider, orgId));
      for (const s of v.statuses ?? []) {
        const st = STATUS[s.status];
        if (!st) continue;
        const err = s.errors?.[0];
        out.push({
          type: 'status',
          provider,
          ...(orgId ? { orgId } : {}),
          providerMessageId: s.id,
          status: st,
          at: iso(s.timestamp),
          ...(err ? { error: err.message ?? err.title ?? `Error ${err.code ?? ''}`.trim() } : {}),
        });
      }
    }
  }
  return out;
}

/** X-Hub-Signature-256 check (Meta signs with the app secret). */
export function verifyHubSignature(secret: string, raw: string, header: string | null): boolean {
  if (!secret || !header) return false;
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw, 'utf8').digest('hex'));
  const got = Buffer.from(header.trim());
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export function signHub(secret: string, raw: string): string {
  return 'sha256=' + createHmac('sha256', secret).update(raw, 'utf8').digest('hex');
}

/** Build a Cloud API webhook body for one inbound text (Playground, tests, the mock's auto replies). */
export function cloudInboundFixture(o: { id: string; from: string; name?: string; text: string; businessNumber?: string; at?: Date; referral?: WaReferral }): CloudWebhookBody {
  const wa = o.from.replace(/\D/g, '');
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'mock_waba',
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { display_phone_number: (o.businessNumber ?? '+910000000000').replace(/\D/g, ''), phone_number_id: 'mock_phone' },
              contacts: [{ wa_id: wa, profile: { name: o.name ?? 'WhatsApp user' } }],
              messages: [
                { id: o.id, from: wa, timestamp: String(Math.floor((o.at ?? new Date()).getTime() / 1000)), type: 'text', text: { body: o.text }, ...(o.referral ? { referral: o.referral } : {}) },
              ],
            },
          },
        ],
      },
    ],
  };
}

// ---------- send payloads (POST https://graph.facebook.com/{v}/{phone_number_id}/messages) ----------
const to = (n: string): string => n.replace(/\D/g, '');

export function textPayload(n: string, body: string, previewUrl = false) {
  return { messaging_product: 'whatsapp', recipient_type: 'individual', to: to(n), type: 'text', text: { body, preview_url: previewUrl } };
}
export function templatePayload(n: string, name: string, language: string, variables: string[], headerMedia?: { kind: WaMediaKind; url: string }) {
  const components: Record<string, unknown>[] = [];
  if (headerMedia) components.push({ type: 'header', parameters: [{ type: headerMedia.kind, [headerMedia.kind]: { link: headerMedia.url } }] });
  if (variables.length) components.push({ type: 'body', parameters: variables.map((t) => ({ type: 'text', text: t })) });
  return { messaging_product: 'whatsapp', to: to(n), type: 'template', template: { name, language: { code: language }, components } };
}
export function mediaPayload(n: string, kind: WaMediaKind, url: string, caption?: string, filename?: string) {
  return { messaging_product: 'whatsapp', to: to(n), type: kind, [kind]: { link: url, ...(caption && kind !== 'audio' ? { caption } : {}), ...(filename && kind === 'document' ? { filename } : {}) } };
}
export function interactivePayload(n: string, body: string, buttons: { id: string; title: string }[], footer?: string) {
  return {
    messaging_product: 'whatsapp',
    to: to(n),
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: body },
      ...(footer ? { footer: { text: footer } } : {}),
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
    },
  };
}
export function readPayload(providerMessageId: string) {
  return { messaging_product: 'whatsapp', status: 'read', message_id: providerMessageId };
}
