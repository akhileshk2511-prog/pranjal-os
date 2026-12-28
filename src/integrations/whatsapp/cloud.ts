// Meta WhatsApp Cloud API shapes: webhook parsing and send payloads. Gupshup, Interakt, AiSensy, Wati and
// Gallabox all forward Meta's webhook body (some wrapped), so this parser is shared by every adapter and the mock.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { explainMetaError, MetaGraphError } from '@/integrations/meta/graph';
import type { WaDeliveryStatus, WaEvent, WaInboundEvent, WaMediaKind, WaReferral, WaTemplateUpdate, WhatsAppProviderKey } from './types';

/**
 * WhatsApp's business-scoped user id, e.g. IN.1349120865530274. People who use a WhatsApp username can hide their
 * number, and then this id is all we get. It always has a two letter prefix and a dot, so it is never a phone number.
 */
export function isWaUserId(v: string | null | undefined): boolean {
  return !!v && /^[A-Z]{2}\.(?:ENT\.)?[A-Za-z0-9]{4,}$/i.test(v);
}

interface CloudMessage {
  id: string;
  from?: string;
  from_user_id?: string;
  timestamp?: string;
  type: string;
  text?: { body: string };
  image?: CloudMedia;
  document?: CloudMedia & { filename?: string };
  video?: CloudMedia;
  audio?: CloudMedia;
  sticker?: CloudMedia;
  reaction?: { message_id?: string; emoji?: string };
  context?: { id?: string };
  contacts?: { name?: { formatted_name?: string }; phones?: { phone?: string }[] }[];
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
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}
interface CloudValue {
  metadata?: { display_phone_number?: string; phone_number_id?: string };
  contacts?: { wa_id?: string; user_id?: string; profile?: { name?: string; username?: string } }[];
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
  const contact = v.contacts?.find((c) => (m.from ? c.wa_id === m.from : c.user_id === m.from_user_id)) ?? v.contacts?.[0];
  const phone = m.from ?? contact?.wa_id;
  const userId = m.from_user_id ?? contact?.user_id;
  const name = contact?.profile?.name || contact?.profile?.username;
  const base: WaInboundEvent = {
    type: 'message',
    provider,
    ...(orgId ? { orgId } : {}),
    externalId: m.id,
    from: phone ? plus(phone) : '',
    ...(userId && isWaUserId(userId) ? { userId } : {}),
    ...(v.metadata?.phone_number_id ? { phoneNumberId: v.metadata.phone_number_id } : {}),
    ...(v.metadata?.display_phone_number ? { to: plus(v.metadata.display_phone_number) } : {}),
    ...(name ? { profileName: name } : {}),
    at: iso(m.timestamp),
    kind: 'unknown',
    ...(m.referral ? { referral: m.referral } : {}),
    ...(m.context?.id ? { replyTo: m.context.id } : {}),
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
    case 'sticker':
      return media('image', m.sticker);
    case 'reaction':
      return { ...base, kind: 'reaction', reaction: { messageId: m.reaction?.message_id ?? '', emoji: m.reaction?.emoji || null } };
    case 'contacts':
      return { ...base, kind: 'unknown', text: (m.contacts ?? []).map((c) => `Contact: ${c.name?.formatted_name ?? 'no name'} ${c.phones?.[0]?.phone ?? ''}`.trim()).join('\n') || 'Contact' };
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
      for (const m of v.messages ?? []) {
        if (!m.from && !isWaUserId(m.from_user_id ?? v.contacts?.[0]?.user_id)) continue; // nobody to attach it to
        if (m.type === 'reaction' && !m.reaction?.message_id) continue;
        out.push(inbound(m, v, provider, orgId));
      }
      for (const s of v.statuses ?? []) {
        const st = STATUS[s.status];
        if (!st) continue;
        const err = s.errors?.[0];
        out.push({
          type: 'status',
          provider,
          ...(orgId ? { orgId } : {}),
          providerMessageId: s.id,
          ...(v.metadata?.phone_number_id ? { phoneNumberId: v.metadata.phone_number_id } : {}),
          status: st,
          at: iso(s.timestamp),
          ...(err ? { error: explainMetaError(new MetaGraphError(err.message ?? err.title ?? 'Failed', 400, err.code ?? null, null, err.error_data?.details ?? null)) } : {}),
        });
      }
    }
  }
  return out;
}

/** Template approvals in a webhook body. */
export function parseTemplateUpdates(body: unknown): WaTemplateUpdate[] {
  const out: WaTemplateUpdate[] = [];
  for (const e of (body as CloudWebhookBody | null)?.entry ?? []) {
    for (const c of e.changes ?? []) {
      if (c.field !== 'message_template_status_update') continue;
      const v = (c.value ?? {}) as { event?: string; message_template_id?: string | number; reason?: string };
      if (v.event && v.message_template_id) out.push({ templateId: String(v.message_template_id), status: v.event, ...(v.reason && v.reason !== 'NONE' ? { reason: v.reason } : {}) });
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
/** Phone numbers go in `to`; a WhatsApp user id goes in `recipient`. */
const addressed = (n: string) => (isWaUserId(n) ? { recipient: n } : { to: n.replace(/\D/g, '') });

/** Meta rejects template values with line breaks, tabs or runs of spaces. */
export function templateValue(v: string): string {
  return v.replace(/\s*[\r\n]+\s*/g, ' | ').replace(/\s{2,}/g, ' ').trim();
}

export function textPayload(n: string, body: string, previewUrl = false) {
  return { messaging_product: 'whatsapp', recipient_type: 'individual', ...addressed(n), type: 'text', text: { body, preview_url: previewUrl } };
}
export function templatePayload(n: string, name: string, language: string, variables: string[], headerMedia?: { kind: WaMediaKind; url: string }) {
  const components: Record<string, unknown>[] = [];
  if (headerMedia) components.push({ type: 'header', parameters: [{ type: headerMedia.kind, [headerMedia.kind]: { link: headerMedia.url } }] });
  if (variables.length) components.push({ type: 'body', parameters: variables.map((t) => ({ type: 'text', text: templateValue(t) })) });
  return { messaging_product: 'whatsapp', ...addressed(n), type: 'template', template: { name, language: { code: language }, components } };
}
/** `source` is a public https link, or `{ id }` for a file uploaded to Meta. */
export function mediaPayload(n: string, kind: WaMediaKind, source: string | { id: string }, caption?: string, filename?: string) {
  return { messaging_product: 'whatsapp', ...addressed(n), type: kind, [kind]: { ...(typeof source === 'string' ? { link: source } : source), ...(caption && kind !== 'audio' ? { caption } : {}), ...(filename && kind === 'document' ? { filename } : {}) } };
}
export function reactionPayload(n: string, target: string, emoji: string | null) {
  return { messaging_product: 'whatsapp', recipient_type: 'individual', ...addressed(n), type: 'reaction', reaction: { message_id: target, emoji: emoji ?? '' } };
}
export function listPayload(n: string, body: string, list: { button: string; rows: { id: string; title: string; description?: string }[] }, footer?: string) {
  return {
    messaging_product: 'whatsapp',
    ...addressed(n),
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: body },
      ...(footer ? { footer: { text: footer } } : {}),
      action: {
        button: list.button.slice(0, 20),
        sections: [{ rows: list.rows.slice(0, 10).map((r) => ({ id: r.id, title: r.title.slice(0, 24), ...(r.description ? { description: r.description.slice(0, 72) } : {}) })) }],
      },
    },
  };
}
/** Quote an earlier message. */
export function withReply<T extends object>(payload: T, replyTo?: string): T {
  return replyTo ? { ...payload, context: { message_id: replyTo } } : payload;
}
export function interactivePayload(n: string, body: string, buttons: { id: string; title: string }[], footer?: string) {
  return {
    messaging_product: 'whatsapp',
    ...addressed(n),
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
