// Messaging core (server only): conversations, inbound ingest, outbound send, receipts.
// Used by the inbox actions, the WhatsApp webhook route and the worker (whatsapp.event), so nothing here uses
// next/server `after`: callers publish realtime events once their transaction has committed.
import 'server-only';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { broadcastRecipients, contacts, conversations, leads, messages, messageTemplates, users } from '@/db/schema';
import { storage } from '@/integrations/storage';
import { isWaUserId, isWindowOpen, needsWindow } from '@/integrations/whatsapp';
import { publish, toastUser, type Topic } from '@/lib/realtime/server';
import { maskEmail, maskPhone } from '@/lib/rbac';
import { markFirstContact } from '@/modules/calls/processor';
import { publishActivity, recordActivity } from '@/modules/timeline/write';
import { whatsappSender } from '@/modules/whatsapp/connection';
import { fileForWhatsApp } from '@/modules/whatsapp/media';
import type { ActivityType, TimelineItem } from '@/modules/timeline/types';
import {
  CHANNEL_LABEL,
  INBOX_CONVERSATION_EVENT,
  INBOX_MESSAGE_EVENT,
  INBOX_STATUS_EVENT,
  nextStatus,
  type Channel,
  type ConversationItem,
  type InboxStatusEvent,
  type MessageItem,
  type MessageMedia,
  type MessageStatus,
} from './types';

export const inboxTopic = (orgId: string): Topic => `org:${orgId}:inbox`;

export class MessagingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MessagingError';
  }
}
/** A receipt arrived before its message row committed; the worker retries it. */
export class MessageNotReadyError extends Error {}

type ConvRow = typeof conversations.$inferSelect;
type MsgRow = typeof messages.$inferSelect;

const ACTIVITY: Record<Channel, ActivityType> = {
  whatsapp: 'whatsapp',
  sms: 'sms',
  email: 'email',
  instagram_dm: 'instagram',
  facebook_messenger: 'instagram',
  website_chat: 'enquiry',
};

const last10 = (s: string): string => s.replace(/\D/g, '').slice(-10);
const isPhoneChannel = (c: Channel): boolean => c === 'whatsapp' || c === 'sms';

export function normaliseAddress(channel: Channel, address: string): string {
  const a = address.trim();
  if (channel === 'whatsapp' && isWaUserId(a)) return a;
  if (isPhoneChannel(channel)) {
    const d = a.replace(/\D/g, '');
    return d.length === 10 ? `+91${d}` : `+${d}`;
  }
  if (channel === 'email') return a.toLowerCase();
  if (channel === 'instagram_dm') return a.replace(/^@/, '').toLowerCase();
  return a;
}

export function maskAddress(channel: Channel, address: string | null): string | null {
  if (!address) return null;
  if (channel === 'whatsapp' && isWaUserId(address)) return 'Number hidden';
  if (isPhoneChannel(channel)) return maskPhone(address);
  if (channel === 'email') return maskEmail(address);
  if (channel === 'instagram_dm') return `@${address}`;
  return null;
}

export function previewOf(body: string | null | undefined, media: MessageMedia[] = [], note = false): string {
  const t = (body ?? '').replace(/\s+/g, ' ').trim();
  const p = t || (media[0] ? `[${media[0].filename ?? (media[0].mime?.split('/')[0] ?? 'file')}]` : '');
  return (note ? `Note: ${p}` : p).slice(0, 140);
}

// ---------- reads used by several paths ----------
export async function conversationItem(tx: Tx, id: string): Promise<ConversationItem | null> {
  const [r] = await tx
    .select({
      c: conversations,
      contactName: contacts.fullName,
      leadCode: leads.code,
      assignedName: users.fullName,
    })
    .from(conversations)
    .leftJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(leads, eq(leads.id, conversations.leadId))
    .leftJoin(users, eq(users.id, conversations.assignedUserId))
    .where(eq(conversations.id, id))
    .limit(1);
  return r ? toConversationItem(r.c, r.contactName, r.leadCode, r.assignedName) : null;
}

export function toConversationItem(c: ConvRow, contactName: string | null, leadCode: string | null, assignedName: string | null): ConversationItem {
  return {
    id: c.id,
    channel: c.channel,
    status: c.status,
    contactId: c.contactId,
    contactName: contactName ?? c.displayName ?? (c.channel === 'instagram_dm' && c.channelAddress ? `@${c.channelAddress}` : 'Unknown sender'),
    addressMasked: maskAddress(c.channel, c.channelAddress),
    leadId: c.leadId,
    leadCode,
    assignedUserId: c.assignedUserId,
    assignedName,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    lastInboundAt: c.lastInboundAt?.toISOString() ?? null,
    preview: c.lastMessagePreview,
    unreadCount: c.unreadCount,
    botPaused: !!c.botPausedAt,
  };
}

/** What messages.media holds: our own storage key once the file is here, WhatsApp's media id until then. */
export interface StoredMedia {
  mediaId?: string;
  waMediaId?: string;
  failed?: boolean;
  url?: string;
  mime?: string;
  caption?: string;
  filename?: string;
}

function toMedia(x: StoredMedia): MessageMedia {
  return {
    url: x.url ?? (x.mediaId ? storage().url('private-docs', x.mediaId, { expiresInSeconds: 3600 }) : undefined),
    mime: x.mime,
    caption: x.caption,
    filename: x.filename,
    ...(x.waMediaId && !x.mediaId ? { state: x.failed ? ('failed' as const) : ('loading' as const) } : {}),
  };
}

export function toMessageItem(m: MsgRow, senderName: string | null, templateName: string | null, quoted?: Pick<MsgRow, 'id' | 'direction' | 'body' | 'media'> | null): MessageItem {
  return {
    id: m.id,
    conversationId: m.conversationId,
    direction: m.direction,
    body: m.body,
    media: m.media.map(toMedia),
    isInternalNote: m.isInternalNote,
    isAiDraft: m.isAiDraft,
    status: m.status,
    senderUserId: m.senderUserId,
    senderName,
    templateName,
    error: m.error,
    replyTo: quoted ? { id: quoted.id, text: previewOf(quoted.body, quoted.media.map(toMedia)) || 'Message', from: quoted.direction === 'inbound' ? 'customer' : 'us' } : null,
    reactions: m.reactions,
    interactive: m.interactive,
    createdAt: m.createdAt.toISOString(),
    deliveredAt: m.deliveredAt?.toISOString() ?? null,
    readAt: m.readAt?.toISOString() ?? null,
  };
}

/** The quoted message, when it is in the same conversation. */
async function quotedRow(tx: Tx, conversationId: string, by: { id: string } | { providerMessageId: string } | null): Promise<MsgRow | null> {
  if (!by) return null;
  const [q] = await tx
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), 'id' in by ? eq(messages.id, by.id) : eq(messages.providerMessageId, by.providerMessageId)))
    .limit(1);
  return q ?? null;
}

async function findContact(tx: Tx, channel: Channel, address: string): Promise<{ id: string; fullName: string; ownerUserId: string | null } | null> {
  const cols = { id: contacts.id, fullName: contacts.fullName, ownerUserId: contacts.ownerUserId };
  if (channel === 'whatsapp' && isWaUserId(address)) return null;
  if (isPhoneChannel(channel)) {
    const n = last10(address);
    if (n.length < 10) return null;
    const [c] = await tx
      .select(cols)
      .from(contacts)
      .where(and(isNull(contacts.deletedAt), sql`(${contacts.phoneNormalized} = ${n} or right(regexp_replace(coalesce(${contacts.whatsappPhone}, ''), '\\D', '', 'g'), 10) = ${n})`))
      .orderBy(desc(contacts.updatedAt))
      .limit(1);
    return c ?? null;
  }
  if (channel === 'email') {
    const [c] = await tx.select(cols).from(contacts).where(and(isNull(contacts.deletedAt), sql`lower(${contacts.primaryEmail}) = ${address.toLowerCase()}`)).limit(1);
    return c ?? null;
  }
  return null;
}

async function latestLead(tx: Tx, contactId: string): Promise<{ id: string; ownerUserId: string | null } | null> {
  const [l] = await tx
    .select({ id: leads.id, ownerUserId: leads.ownerUserId })
    .from(leads)
    .where(and(eq(leads.contactId, contactId), isNull(leads.deletedAt)))
    .orderBy(sql`case when ${leads.status} in ('won', 'lost', 'junk') then 1 else 0 end`, desc(leads.createdAt))
    .limit(1);
  return l ?? null;
}

/** Find or create the one conversation per (channel, address). Links contact, lead and assignee when known. */
export async function upsertConversation(
  tx: Tx,
  o: { orgId: string; channel: Channel; address: string; contactId?: string | null; leadId?: string | null; assignedUserId?: string | null; provider?: string },
): Promise<ConvRow> {
  const [row] = await tx
    .insert(conversations)
    .values({
      organisationId: o.orgId,
      channel: o.channel,
      channelAddress: o.address,
      contactId: o.contactId ?? null,
      leadId: o.leadId ?? null,
      assignedUserId: o.assignedUserId ?? null,
      provider: o.provider ?? 'mock',
    })
    .onConflictDoUpdate({
      target: [conversations.organisationId, conversations.channel, conversations.channelAddress],
      set: {
        contactId: sql`coalesce(${conversations.contactId}, excluded.contact_id)`,
        leadId: sql`coalesce(${conversations.leadId}, excluded.lead_id)`,
        assignedUserId: sql`coalesce(${conversations.assignedUserId}, excluded.assigned_user_id)`,
        deletedAt: null,
      },
    })
    .returning();
  return row!;
}

/** The lead's conversation on a channel (WhatsApp by default), created on first use. Needs the contact's number. */
export async function conversationForLead(tx: Tx, orgId: string, leadId: string, channel: Channel = 'whatsapp'): Promise<ConvRow> {
  const [l] = await tx
    .select({ id: leads.id, contactId: leads.contactId, ownerUserId: leads.ownerUserId, phone: contacts.primaryPhone, wa: contacts.whatsappPhone, email: contacts.primaryEmail })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!l) throw new MessagingError('Lead not found');
  const raw = channel === 'email' ? l.email : channel === 'whatsapp' ? (l.wa ?? l.phone) : l.phone;
  if (!raw) throw new MessagingError(channel === 'email' ? 'This contact has no email address' : 'This contact has no phone number');
  const address = normaliseAddress(channel, raw);
  const [existing] = await tx
    .select()
    .from(conversations)
    .where(and(eq(conversations.channel, channel), eq(conversations.channelAddress, address)))
    .limit(1);
  if (existing) {
    if (!existing.leadId || !existing.contactId) {
      const [u] = await tx
        .update(conversations)
        .set({ leadId: existing.leadId ?? l.id, contactId: existing.contactId ?? l.contactId })
        .where(eq(conversations.id, existing.id))
        .returning();
      return u!;
    }
    return existing;
  }
  return upsertConversation(tx, { orgId, channel, address, contactId: l.contactId, leadId: l.id, assignedUserId: l.ownerUserId });
}

function channelTitle(channel: Channel, dir: 'inbound' | 'outbound', who: string, template?: string | null): string {
  const label = CHANNEL_LABEL[channel];
  if (dir === 'inbound') return `${label} from ${who}`;
  return template ? `${label} template "${template}" sent` : `${label} sent`;
}

// ---------- inbound ----------
/**
 * The address to file a WhatsApp message under. People with a username can hide their number, so the same person may
 * write with a phone number one day and only a user id the next. The user id is remembered on the conversation
 * (external_thread_id), and a chat that began without a number takes the number once WhatsApp shows it.
 */
async function whatsappAddress(tx: Tx, phone: string, userId: string): Promise<string> {
  const byUser = and(eq(conversations.channel, 'whatsapp'), eq(conversations.externalThreadId, userId));
  if (!phone) {
    const [c] = await tx.select({ address: conversations.channelAddress }).from(conversations).where(byUser).orderBy(desc(conversations.updatedAt)).limit(1);
    return c?.address ?? userId;
  }
  const address = normaliseAddress('whatsapp', phone);
  const [known] = await tx.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.channel, 'whatsapp'), eq(conversations.channelAddress, address))).limit(1);
  if (!known) await tx.update(conversations).set({ channelAddress: address }).where(and(byUser, eq(conversations.channelAddress, userId)));
  return address;
}

export interface InboundInput {
  orgId: string;
  channel: Channel;
  address: string;
  /** WhatsApp's id for this person, when it sends one. The address may then be empty. */
  waUserId?: string;
  name?: string | null;
  text?: string | null;
  media?: StoredMedia[];
  provider: string;
  providerMessageId: string;
  /** Provider id of the message the customer quoted. */
  replyTo?: string;
  at?: Date;
  /** Lead created for this message (CTWA), linked to the conversation. */
  leadId?: string | null;
}

export interface InboundResult {
  conversation: ConversationItem;
  message: MessageItem;
  activity: TimelineItem | null;
  notifyUserId: string | null;
}

/** Store one customer message. Returns null for a repeat delivery of the same provider message id. */
export async function ingestInbound(tx: Tx, i: InboundInput): Promise<InboundResult | null> {
  const [dup] = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.provider, i.provider), eq(messages.providerMessageId, i.providerMessageId)))
    .limit(1);
  if (dup) return null;
  const at = i.at ?? new Date();
  const address = i.waUserId ? await whatsappAddress(tx, i.address, i.waUserId) : normaliseAddress(i.channel, i.address);
  let lead: { id: string; ownerUserId: string | null } | null = null;
  let contact = await findContact(tx, i.channel, address);
  if (i.leadId) {
    const [l] = await tx.select({ id: leads.id, ownerUserId: leads.ownerUserId, contactId: leads.contactId }).from(leads).where(eq(leads.id, i.leadId)).limit(1);
    if (l) {
      lead = { id: l.id, ownerUserId: l.ownerUserId };
      if (!contact) {
        const [c] = await tx.select({ id: contacts.id, fullName: contacts.fullName, ownerUserId: contacts.ownerUserId }).from(contacts).where(eq(contacts.id, l.contactId)).limit(1);
        contact = c ?? null;
      }
    }
  }
  if (!lead && contact) lead = await latestLead(tx, contact.id);
  let conv = await upsertConversation(tx, {
    orgId: i.orgId,
    channel: i.channel,
    address,
    contactId: contact?.id ?? null,
    leadId: lead?.id ?? null,
    assignedUserId: lead?.ownerUserId ?? contact?.ownerUserId ?? null,
    provider: i.provider,
  });
  const media = i.media ?? [];
  const quoted = await quotedRow(tx, conv.id, i.replyTo ? { providerMessageId: i.replyTo } : null);
  const [m] = await tx
    .insert(messages)
    .values({
      organisationId: i.orgId,
      conversationId: conv.id,
      channel: i.channel,
      direction: 'inbound',
      contactId: conv.contactId,
      leadId: conv.leadId,
      body: i.text ?? null,
      media,
      replyToId: quoted?.id ?? null,
      status: 'received',
      provider: i.provider,
      providerMessageId: i.providerMessageId,
      sentAt: at,
      createdAt: at,
    })
    .returning();
  const [c2] = await tx
    .update(conversations)
    .set({
      lastMessageAt: sql`greatest(coalesce(${conversations.lastMessageAt}, ${at.toISOString()}::timestamptz), ${at.toISOString()}::timestamptz)`,
      lastInboundAt: sql`greatest(coalesce(${conversations.lastInboundAt}, ${at.toISOString()}::timestamptz), ${at.toISOString()}::timestamptz)`,
      lastMessagePreview: previewOf(i.text, media),
      unreadCount: sql`${conversations.unreadCount} + 1`,
      ...(i.name ? { displayName: i.name.slice(0, 120) } : {}),
      ...(i.waUserId ? { externalThreadId: i.waUserId } : {}),
      status: 'open',
      snoozedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, conv.id))
    .returning();
  conv = c2!;
  const who = contact?.fullName ?? i.name ?? (i.channel === 'instagram_dm' ? `@${address}` : 'a new sender');
  let activity: TimelineItem | null = null;
  if (conv.leadId || conv.contactId) {
    activity = await recordActivity(tx, {
      orgId: i.orgId,
      type: ACTIVITY[i.channel],
      subjectType: conv.leadId ? 'lead' : 'contact',
      subjectId: (conv.leadId ?? conv.contactId)!,
      leadId: conv.leadId,
      contactId: conv.contactId,
      title: channelTitle(i.channel, 'inbound', who),
      body: previewOf(i.text, media),
      meta: { direction: 'inbound', channel: i.channel, conversationId: conv.id },
      refTable: 'messages',
      refId: m!.id,
      occurredAt: at,
    });
  }
  const item = (await conversationItem(tx, conv.id))!;
  return { conversation: item, message: toMessageItem(m!, null, null, quoted), activity, notifyUserId: conv.assignedUserId };
}

/** Publish an inbound message after commit: inbox, lead timeline and a toast for the assignee. */
export async function publishInbound(orgId: string, r: InboundResult): Promise<void> {
  await publish(inboxTopic(orgId), INBOX_MESSAGE_EVENT, { conversation: r.conversation, message: r.message });
  if (r.activity) await publishActivity(orgId, r.activity);
  if (r.notifyUserId) {
    await toastUser(r.notifyUserId, {
      title: `${CHANNEL_LABEL[r.conversation.channel]} from ${r.conversation.contactName}`,
      description: (r.message.body ?? '').slice(0, 80) || undefined,
      tone: 'info',
    });
  }
}

// ---------- outbound ----------
export type OutboundInput = OutboundContent & {
  /** Our id of the message to quote (WhatsApp). */
  replyToId?: string;
};
type OutboundContent =
  | { kind: 'text'; body: string; aiDraft?: boolean }
  | { kind: 'note'; body: string }
  | { kind: 'media'; media: MessageMedia & { key?: string }; caption?: string }
  | { kind: 'interactive'; body: string; buttons?: { id: string; title: string }[]; list?: { button: string; rows: { id: string; title: string; description?: string }[] } }
  /** `variables` are in the order the placeholders appear in the body, which is how Meta numbers them. */
  | { kind: 'template'; templateId: string; templateName: string; language: string; variables: string[]; renderedBody: string };

export interface Sender {
  orgId: string;
  userId: string | null;
  fullName: string | null;
  /** The WhatsApp bot is answering: it does not count as our first contact, and the chat stays unread for the team. */
  bot?: boolean;
}

export interface OutboundResult {
  conversation: ConversationItem;
  message: MessageItem;
  activity: TimelineItem | null;
}

export async function sendOutbound(tx: Tx, sender: Sender, conversationId: string, input: OutboundInput): Promise<OutboundResult> {
  const [conv] = await tx.select().from(conversations).where(and(eq(conversations.id, conversationId), isNull(conversations.deletedAt))).limit(1);
  if (!conv) throw new MessagingError('Conversation not found');
  const isNote = input.kind === 'note';
  if (!isNote && conv.contactId) {
    const [c] = await tx.select({ dnc: contacts.doNotContact }).from(contacts).where(eq(contacts.id, conv.contactId)).limit(1);
    if (c?.dnc) throw new MessagingError('This contact asked not to be contacted');
  }
  if (conv.channel === 'whatsapp' && needsWindow(input.kind) && !isWindowOpen(conv.lastInboundAt)) {
    throw new MessagingError('The 24 hour window is closed. Send an approved template instead.');
  }
  if (input.kind === 'interactive' && conv.channel !== 'whatsapp') throw new MessagingError('Buttons and menus are for WhatsApp');
  const quoted = await quotedRow(tx, conv.id, input.replyToId ? { id: input.replyToId } : null);
  if (input.replyToId && (!quoted || quoted.isInternalNote)) throw new MessagingError('The message you are replying to is not in this chat');
  if (input.kind === 'template' && conv.channel !== 'whatsapp' && conv.channel !== 'sms') {
    throw new MessagingError('Templates are for WhatsApp and SMS');
  }
  const now = new Date();
  const body =
    input.kind === 'text' || input.kind === 'note' || input.kind === 'interactive'
      ? input.body.trim()
      : input.kind === 'template'
        ? input.renderedBody
        : (input.caption ?? null);
  const media: MessageMedia[] = input.kind === 'media' ? [{ url: input.media.url, mime: input.media.mime, caption: input.caption, filename: input.media.filename }] : [];
  const storedMedia = input.kind === 'media' ? [{ mediaId: input.media.key, url: input.media.key ? undefined : input.media.url, mime: input.media.mime, caption: input.caption, filename: input.media.filename }] : [];
  const [m] = await tx
    .insert(messages)
    .values({
      organisationId: sender.orgId,
      conversationId: conv.id,
      channel: conv.channel,
      direction: 'outbound',
      contactId: conv.contactId,
      leadId: conv.leadId,
      senderUserId: sender.userId,
      templateId: input.kind === 'template' ? input.templateId : null,
      body,
      media: storedMedia,
      replyToId: quoted?.id ?? null,
      interactive: input.kind === 'interactive' ? (input.list ? { button: input.list.button, options: input.list.rows } : { options: input.buttons ?? [] }) : null,
      isInternalNote: isNote,
      isAiDraft: input.kind === 'text' && !!input.aiDraft,
      status: isNote ? 'sent' : 'queued',
      provider: isNote ? 'internal' : 'mock',
      sentAt: isNote ? now : null,
      createdAt: now,
    })
    .returning();
  let msg = m!;
  if (!isNote) {
    let providerMessageId: string;
    let provider = 'mock';
    if (conv.channel === 'whatsapp') {
      const base = { orgId: sender.orgId, messageId: msg.id, to: conv.channelAddress ?? '', ...(quoted?.providerMessageId ? { replyTo: quoted.providerMessageId } : {}) };
      try {
        const wa = await whatsappSender(tx);
        provider = wa.key;
        const file = input.kind === 'media' && input.media.key && wa.live ? await fileForWhatsApp(input.media.key, input.media.mime, input.media.filename) : null;
        const r =
          input.kind === 'template'
            ? await wa.sendTemplate({ ...base, templateName: input.templateName, language: input.language, variables: input.variables, renderedBody: input.renderedBody })
            : input.kind === 'media'
              ? await wa.sendMedia({ ...base, kind: file?.kind ?? mediaKind(input.media.mime), url: input.media.url ?? '', ...(file ? { file } : {}), caption: input.caption, filename: file?.filename ?? input.media.filename })
              : input.kind === 'interactive'
                ? await wa.sendInteractive({ ...base, body: input.body, ...(input.list ? { list: input.list } : { buttons: input.buttons ?? [] }) })
                : await wa.sendText({ ...base, body: body ?? '' });
        providerMessageId = r.providerMessageId;
      } catch (e) {
        throw new MessagingError(e instanceof Error ? e.message : 'WhatsApp send failed');
      }
    } else {
      // Instagram, website chat, email and SMS replies go through their mock channels here; nothing leaves the machine.
      providerMessageId = `mock.${conv.channel}.${msg.id}`;
    }
    const [u] = await tx
      .update(messages)
      .set({ status: 'sent', sentAt: now, provider, providerMessageId, ...(conv.channel !== 'whatsapp' ? { deliveredAt: now, status: 'delivered' as const } : {}) })
      .where(eq(messages.id, msg.id))
      .returning();
    msg = u!;
    if (conv.leadId && !sender.bot) await markFirstContact(tx, conv.leadId, now);
  }
  const [c2] = await tx
    .update(conversations)
    .set({
      lastMessageAt: now,
      lastMessagePreview: previewOf(body, media, isNote),
      ...(isNote || sender.bot ? {} : { unreadCount: 0 }),
      assignedUserId: sql`coalesce(${conversations.assignedUserId}, ${sender.userId}::uuid)`,
      status: conv.status === 'closed' && !isNote ? 'open' : conv.status,
      updatedAt: now,
    })
    .where(eq(conversations.id, conv.id))
    .returning();
  let activity: TimelineItem | null = null;
  if (!isNote && (c2!.leadId || c2!.contactId)) {
    activity = await recordActivity(tx, {
      orgId: sender.orgId,
      type: ACTIVITY[conv.channel],
      subjectType: c2!.leadId ? 'lead' : 'contact',
      subjectId: (c2!.leadId ?? c2!.contactId)!,
      leadId: c2!.leadId,
      contactId: c2!.contactId,
      actorUserId: sender.userId,
      title: channelTitle(conv.channel, 'outbound', '', input.kind === 'template' ? input.templateName : null),
      body: previewOf(body, media),
      meta: { direction: 'outbound', channel: conv.channel, conversationId: conv.id, ...(input.kind === 'template' ? { template: input.templateName } : {}) },
      refTable: 'messages',
      refId: msg.id,
      occurredAt: now,
    });
  }
  const conversation = (await conversationItem(tx, conv.id))!;
  return {
    conversation,
    message: toMessageItem(msg, sender.fullName, input.kind === 'template' ? input.templateName : null, quoted),
    activity,
  };
}

function mediaKind(mime: string | undefined): 'image' | 'document' | 'video' | 'audio' {
  const t = mime?.split('/')[0];
  return t === 'image' || t === 'video' || t === 'audio' ? t : 'document';
}

export async function publishOutbound(orgId: string, r: OutboundResult): Promise<void> {
  await publish(inboxTopic(orgId), INBOX_MESSAGE_EVENT, { conversation: r.conversation, message: r.message });
  if (r.activity) await publishActivity(orgId, r.activity);
}

/** Send a changed message to open inboxes again, for example once its file has arrived. */
export async function publishMessage(orgId: string, messageId: string): Promise<void> {
  const d = await withOrg({ orgId }, async (tx) => {
    const [r] = await tx
      .select({ m: messages, sender: users.fullName, template: messageTemplates.name })
      .from(messages)
      .leftJoin(users, eq(users.id, messages.senderUserId))
      .leftJoin(messageTemplates, eq(messageTemplates.id, messages.templateId))
      .where(eq(messages.id, messageId))
      .limit(1);
    const conversation = r ? await conversationItem(tx, r.m.conversationId) : null;
    if (!r || !conversation) return null;
    const quoted = await quotedRow(tx, r.m.conversationId, r.m.replyToId ? { id: r.m.replyToId } : null);
    return { conversation, message: toMessageItem(r.m, r.sender, r.template, quoted) };
  });
  if (d) await publish(inboxTopic(orgId), INBOX_MESSAGE_EVENT, d);
}

export async function publishConversation(orgId: string, c: ConversationItem): Promise<void> {
  await publish(inboxTopic(orgId), INBOX_CONVERSATION_EVENT, c);
}

// ---------- reactions ----------
/** Our emoji on a customer's message. Null takes it back. Counts as a reply for WhatsApp, so it needs an open window. */
export async function reactToMessage(tx: Tx, orgId: string, messageId: string, emoji: string | null): Promise<{ conversationId: string }> {
  const [r] = await tx
    .select({ m: messages, address: conversations.channelAddress, lastInboundAt: conversations.lastInboundAt })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!r) throw new MessagingError('Message not found');
  if (r.m.channel !== 'whatsapp' || r.m.direction !== 'inbound' || !r.m.providerMessageId) throw new MessagingError('You can react to WhatsApp messages from the customer');
  if (!isWindowOpen(r.lastInboundAt)) throw new MessagingError('The 24 hour window is closed. Send an approved template instead.');
  try {
    await (await whatsappSender(tx)).sendReaction({ orgId, messageId, to: r.address ?? '', target: r.m.providerMessageId, emoji });
  } catch (e) {
    throw new MessagingError(e instanceof Error ? e.message : 'WhatsApp did not take the reaction');
  }
  await setReaction(tx, messageId, 'us', emoji);
  return { conversationId: r.m.conversationId };
}

async function setReaction(tx: Tx, messageId: string, who: 'customer' | 'us', emoji: string | null): Promise<void> {
  const set = emoji ? sql`${messages.reactions} || jsonb_build_object(${who}::text, ${emoji.slice(0, 16)}::text)` : sql`${messages.reactions} - ${who}::text`;
  await tx.update(messages).set({ reactions: set }).where(eq(messages.id, messageId));
}

/** A customer's reaction. Returns our message id, or throws MessageNotReadyError when the message is not here yet. */
export async function applyReaction(tx: Tx, e: { provider: string; providerMessageId: string; emoji: string | null }): Promise<string> {
  const [m] = await tx.select({ id: messages.id }).from(messages).where(and(eq(messages.provider, e.provider), eq(messages.providerMessageId, e.providerMessageId))).limit(1);
  if (!m) throw new MessageNotReadyError(`No message ${e.providerMessageId} yet`);
  await setReaction(tx, m.id, 'customer', e.emoji);
  return m.id;
}

// ---------- receipts ----------
export async function applyStatus(
  tx: Tx,
  e: { provider: string; providerMessageId: string; status: Exclude<MessageStatus, 'queued' | 'received'>; at: string; error?: string },
): Promise<InboxStatusEvent | null> {
  const [m] = await tx
    .select({ id: messages.id, status: messages.status, conversationId: messages.conversationId })
    .from(messages)
    .where(and(eq(messages.provider, e.provider), eq(messages.providerMessageId, e.providerMessageId)))
    .limit(1);
  if (!m) throw new MessageNotReadyError(`No message ${e.providerMessageId} yet`);
  const next = nextStatus(m.status, e.status);
  const at = new Date(e.at);
  await tx
    .update(messages)
    .set({
      status: next,
      ...(e.status === 'delivered' || e.status === 'read' ? { deliveredAt: sql`coalesce(${messages.deliveredAt}, ${at.toISOString()}::timestamptz)` } : {}),
      ...(e.status === 'read' ? { readAt: sql`coalesce(${messages.readAt}, ${at.toISOString()}::timestamptz)` } : {}),
      ...(e.status === 'failed' ? { error: e.error ?? 'Failed' } : {}),
    })
    .where(eq(messages.id, m.id));
  await tx.update(broadcastRecipients).set({ status: next }).where(eq(broadcastRecipients.messageId, m.id));
  return { conversationId: m.conversationId, messageId: m.id, status: next, at: e.at, error: e.status === 'failed' ? (e.error ?? 'Failed') : null };
}

export async function publishStatus(orgId: string, s: InboxStatusEvent): Promise<void> {
  await publish(inboxTopic(orgId), INBOX_STATUS_EVENT, s);
}

/** Template row for sending, only when approved. */
export async function approvedTemplate(tx: Tx, id: string) {
  const [t] = await tx
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.id, id), eq(messageTemplates.approval, 'approved'), isNull(messageTemplates.deletedAt)))
    .limit(1);
  return t ?? null;
}
