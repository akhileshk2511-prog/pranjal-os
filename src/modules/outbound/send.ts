// One outbound message: thread it into a conversation, store it, hand it to the channel adapter, record the result.
// Callers check eligibility first (see ./eligibility). Real providers only send when LIVE_MODE=true.
import 'server-only';
import { eq, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { contacts, conversations, messages, messageTemplates } from '@/db/schema';
import { emailAdapter } from '@/integrations/email';
import { smsAdapter, type SmsKind } from '@/integrations/sms';
import { htmlToText } from '@/modules/templates/render';
import type { OutChannel } from './eligibility';
import { sendWhatsApp } from './whatsapp-bridge';

export interface OutboundInput {
  orgId: string;
  actorUserId: string | null;
  channel: OutChannel;
  contactId: string;
  leadId?: string | null;
  address: string;
  body: string;
  /** Email only. */
  subject?: string;
  html?: string;
  fromName?: string;
  headers?: Record<string, string>;
  templateId?: string | null;
  templateName?: string | null;
  /** WhatsApp template parameters in order. */
  templateParams?: string[];
  broadcastId?: string | null;
  trackedLinkId?: string | null;
  sms?: { senderId: string; dltTemplateId: string; kind: SmsKind };
}

export interface OutboundResult {
  messageId: string;
  conversationId: string;
  status: 'queued' | 'sent' | 'failed';
  provider: string;
  error?: string;
}

async function templateLanguage(tx: Tx, id: string): Promise<string> {
  const [t] = await tx.select({ language: messageTemplates.language }).from(messageTemplates).where(eq(messageTemplates.id, id)).limit(1);
  return t?.language ?? 'en';
}

export async function sendOutbound(tx: Tx, i: OutboundInput): Promise<OutboundResult> {
  const now = new Date();
  const preview = (i.subject ? `${i.subject}: ` : '') + (i.html ? htmlToText(i.html) : i.body);
  const [conv] = await tx
    .insert(conversations)
    .values({
      organisationId: i.orgId,
      channel: i.channel,
      contactId: i.contactId,
      leadId: i.leadId ?? null,
      channelAddress: i.address,
      lastMessageAt: now,
      lastMessagePreview: preview.slice(0, 140),
      assignedUserId: i.actorUserId,
    })
    .onConflictDoUpdate({
      target: [conversations.organisationId, conversations.channel, conversations.channelAddress],
      set: {
        lastMessageAt: now,
        lastMessagePreview: preview.slice(0, 140),
        leadId: sql`coalesce(${conversations.leadId}, excluded.lead_id)`,
        contactId: sql`coalesce(${conversations.contactId}, excluded.contact_id)`,
        updatedAt: now,
      },
    })
    .returning({ id: conversations.id });

  const [msg] = await tx
    .insert(messages)
    .values({
      organisationId: i.orgId,
      createdBy: i.actorUserId,
      conversationId: conv!.id,
      channel: i.channel,
      direction: 'outbound',
      contactId: i.contactId,
      leadId: i.leadId ?? null,
      senderUserId: i.actorUserId,
      templateId: i.templateId ?? null,
      broadcastId: i.broadcastId ?? null,
      trackedLinkId: i.trackedLinkId ?? null,
      body: i.channel === 'email' ? `${i.subject ?? ''}\n\n${i.html ? htmlToText(i.html) : i.body}` : i.body,
      status: 'queued',
    })
    .returning({ id: messages.id });
  const messageId = msg!.id;

  let res: { providerMessageId: string; status: 'queued' | 'sent' | 'failed'; error?: string };
  let provider = 'mock';
  try {
    if (i.channel === 'sms') {
      if (!i.sms) throw new Error('SMS needs a DLT template');
      const a = smsAdapter();
      provider = a.key;
      res = await a.send({ to: i.address, body: i.body, ...i.sms, ref: messageId });
    } else if (i.channel === 'email') {
      const a = emailAdapter();
      provider = a.key;
      res = await a.send({
        to: { email: i.address },
        from: { email: process.env.EMAIL_FROM ?? 'hello@example.com', name: i.fromName ?? 'Pranjal Properties' },
        subject: i.subject ?? '',
        html: i.html ?? i.body,
        text: i.html ? htmlToText(i.html) : i.body,
        headers: i.headers,
        ref: messageId,
      });
    } else {
      const r = await sendWhatsApp(tx, {
        orgId: i.orgId, messageId, to: i.address, body: i.body, templateName: i.templateName, variables: i.templateParams,
        ...(i.templateName && i.templateId ? { language: await templateLanguage(tx, i.templateId) } : {}),
      });
      provider = r.provider;
      res = r;
    }
  } catch (e) {
    res = { providerMessageId: '', status: 'failed', error: (e as Error).message };
  }

  await tx
    .update(messages)
    .set({
      status: res.status,
      provider,
      providerMessageId: res.providerMessageId || null,
      error: res.error ?? null,
      sentAt: res.status === 'failed' ? null : now,
    })
    .where(eq(messages.id, messageId));
  if (res.status !== 'failed') await tx.update(contacts).set({ lastContactedAt: now }).where(eq(contacts.id, i.contactId));
  return { messageId, conversationId: conv!.id, status: res.status, provider, ...(res.error ? { error: res.error } : {}) };
}
