// What happens around an inbound WhatsApp message besides storing it: a lead for a new sender, fetching files,
// opt-outs and waking the bot. Nothing here may lose the message, so failures are logged and swallowed.
import 'server-only';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { contacts, conversations, users } from '@/db/schema';
import type { WaInboundEvent } from '@/integrations/whatsapp/types';
import { enqueue } from '@/lib/jobs';
import { captureLead } from '@/modules/leads/capture';
import { phoneKey } from '@/modules/leads/capture-schema';
import type { InboundResult } from '@/modules/messaging/service';
import { optOutContact } from '@/modules/outbound/unsubscribe';
import { botSettings, isLiveMode, waAccount, waConfig } from './connection';

/** Only a message that is nothing but the request counts, so "stop by at 5" is not an opt-out. */
export function isStopMessage(text: string | null | undefined): boolean {
  return /^\s*["']?(stop|unsubscribe|opt[\s-]?out|stop (all|messages|promotions))["']?[\s.!]*$/i.test(text ?? '');
}

/** A lead for someone who is not in the CRM yet. Team members, repeat senders and non-Indian numbers get none. */
export async function leadForNewSender(orgId: string, e: WaInboundEvent): Promise<string | null> {
  const key = phoneKey(e.from);
  if (e.provider === 'mock' || !key || isStopMessage(e.text)) return null;
  try {
    const wanted = await withOrg({ orgId }, async (tx) => {
      if (waConfig(await waAccount(tx)).autoLead === false) return false;
      const same = (col: typeof users.phone | typeof contacts.whatsappPhone) => sql`right(regexp_replace(coalesce(${col}, ''), '\\D', '', 'g'), 10) = ${key}`;
      const [c] = await tx.select({ id: contacts.id }).from(contacts).where(and(isNull(contacts.deletedAt), or(eq(contacts.phoneNormalized, key), same(contacts.whatsappPhone)))).limit(1);
      if (c) return false;
      const [u] = await tx.select({ id: users.id }).from(users).where(and(isNull(users.deletedAt), same(users.phone))).limit(1);
      return !u;
    });
    if (!wanted) return null;
    const name = e.profileName?.trim().slice(0, 120);
    const r = await captureLead({
      orgId,
      source: 'whatsapp',
      kind: 'enquiry',
      name: name && name.length >= 2 ? name : 'WhatsApp enquiry',
      phone: e.from,
      message: e.text?.trim().slice(0, 2000) || undefined,
      externalId: e.externalId.slice(0, 200),
      notifyOwner: false, // the message itself already notifies them
      consentSource: 'whatsapp_inbound',
      consent: { purposes: ['data_processing', 'transactional'], noticeVersion: 'whatsapp-inbound-v1', text: 'Wrote to us on WhatsApp first' },
    });
    return r.leadId;
  } catch (err) {
    console.error('[whatsapp] no lead was created for a new sender', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function applyInboundExtras(orgId: string, e: WaInboundEvent, r: InboundResult): Promise<void> {
  try {
    const messageId = r.message.id;
    const conversationId = r.conversation.id;
    if (e.provider === 'meta_cloud' && e.media?.mediaId) await enqueue('whatsapp.media', { orgId, messageId }, { retryLimit: 1 });

    if (isStopMessage(e.text)) {
      if (r.conversation.contactId) await optOutContact(orgId, r.conversation.contactId, 'whatsapp', { source: 'whatsapp_stop', evidence: `Sent "${e.text!.trim().slice(0, 40)}" on WhatsApp` });
      await withOrg({ orgId }, (tx) => tx.update(conversations).set({ botPausedAt: new Date() }).where(eq(conversations.id, conversationId)));
      return;
    }
    // A simulated message must never make the bot write to a real number.
    if (isLiveMode() && e.provider === 'mock') return;
    const on = await withOrg({ orgId }, async (tx) => botSettings(waConfig(await waAccount(tx))).enabled);
    // A short wait lets someone finish typing a thought over several messages; only the last one is answered.
    if (on) await enqueue('whatsapp.bot', { orgId, conversationId, messageId }, { startAfter: 3, retryLimit: 0 });
  } catch (err) {
    console.error('[whatsapp] follow-up on a message failed', err);
  }
}
