// One entry point for every WhatsApp event: the webhook route (inline, after the response) and the worker
// (whatsapp.event, used by the mock's receipts and replies and as the webhook's retry path).
// CTWA: a first message carrying an ad referral goes through the lead-sources pipeline (recordEvent + processEvent,
// which calls parseCtwaMessage and captureLead) before the message is stored, so the conversation links to the new lead.
import 'server-only';
import { withOrg } from '@/db/client';
import { isCtwa, type WaInboundMessage } from '@/integrations/ads';
import type { WaEvent, WaInboundEvent } from '@/integrations/whatsapp/types';
import { processEvent, recordEvent } from '@/modules/lead-sources/ingest';
import { applyInboundExtras, leadForNewSender } from '@/modules/whatsapp/inbound';
import { applyReaction, applyStatus, ingestInbound, publishInbound, publishMessage, publishStatus } from './service';

export { MessageNotReadyError } from './service';

async function ctwaLead(orgId: string, e: WaInboundEvent, simulated: boolean): Promise<string | null> {
  const raw = (e.raw ?? { id: e.externalId, from: e.from.replace(/\D/g, ''), type: 'text', text: { body: e.text ?? '' }, referral: e.referral }) as unknown as WaInboundMessage;
  if (!raw.referral && e.referral) raw.referral = e.referral as WaInboundMessage['referral'];
  if (!isCtwa(raw)) return null;
  const rec = await recordEvent({
    orgId,
    provider: 'ctwa',
    eventType: 'ctwa_message',
    idempotencyKey: `msg:${e.externalId}`,
    payload: { kind: 'ctwa', message: raw, contact: { wa_id: e.from.replace(/\D/g, ''), profile: { name: e.profileName } } },
    isSimulated: simulated,
  });
  if (rec.duplicate) return null;
  const out = await processEvent(orgId, rec.id);
  return out.status === 'processed' ? out.leadId : null;
}

export interface ProcessResult {
  kind: 'message' | 'status';
  applied: boolean;
  conversationId?: string;
}

/** Throws MessageNotReadyError when a receipt beats its message row (the caller retries). */
export async function processWhatsAppEvent(e: WaEvent, orgIdHint?: string, opts: { simulated?: boolean } = {}): Promise<ProcessResult> {
  const orgId = e.orgId ?? orgIdHint;
  if (!orgId) return { kind: e.type, applied: false };
  if (e.type === 'status') {
    const s = await withOrg({ orgId }, (tx) => applyStatus(tx, { provider: e.provider, providerMessageId: e.providerMessageId, status: e.status, at: e.at, error: e.error }));
    if (s) await publishStatus(orgId, s);
    return { kind: 'status', applied: !!s, conversationId: s?.conversationId };
  }
  if (e.kind === 'reaction' && e.reaction) {
    const { messageId: providerMessageId, emoji } = e.reaction;
    const id = await withOrg({ orgId }, (tx) => applyReaction(tx, { provider: e.provider, providerMessageId, emoji }));
    await publishMessage(orgId, id);
    return { kind: 'message', applied: true };
  }
  // Both lead paths need a phone number, which WhatsApp hides for some people.
  let leadId = e.referral && e.from ? await ctwaLead(orgId, e, opts.simulated ?? e.provider === 'mock') : null;
  if (!leadId && e.from) leadId = await leadForNewSender(orgId, e);
  const r = await withOrg({ orgId }, (tx) =>
    ingestInbound(tx, {
      orgId,
      channel: 'whatsapp',
      address: e.from,
      waUserId: e.userId,
      name: e.profileName,
      text: e.text ?? null,
      media: e.media ? [{ waMediaId: e.media.mediaId, url: e.media.url, mime: e.media.mime, caption: e.media.caption, filename: e.media.filename }] : [],
      replyTo: e.replyTo,
      provider: e.provider,
      providerMessageId: e.externalId,
      at: new Date(e.at),
      leadId,
    }),
  );
  if (!r) return { kind: 'message', applied: false };
  await publishInbound(orgId, r);
  await applyInboundExtras(orgId, e, r);
  return { kind: 'message', applied: true, conversationId: r.conversation.id };
}
