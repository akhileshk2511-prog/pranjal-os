'use server';
// Inbox server actions. Every write checks the conversation is visible to the caller, then publishes to
// `org:{orgId}:inbox` (and the lead timeline) after the transaction commits.
import { eq } from 'drizzle-orm';
import { after } from 'next/server';
import { z } from 'zod';
import { cannedReplies, contacts, conversations, messages } from '@/db/schema';
import { simulateInboundWhatsApp } from '@/integrations/whatsapp';
import { storage } from '@/integrations/storage';
import { action, ActionError, type ActionResult } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can, scopeFor } from '@/lib/rbac';
import { resolveLead } from '@/modules/leads/detail/access';
import { receiveInstagramDm } from './instagram';
import { lastRealInbound, showBlueTicks } from '@/modules/whatsapp/receipts';
import { checkInteractive, interactiveContent, interactiveShape } from './interactive';
import { renderTemplate, templateParams, type TemplateVariable } from './render';
import {
  approvedTemplate,
  conversationForLead,
  conversationItem,
  ingestInbound,
  MessagingError,
  publishConversation,
  publishInbound,
  publishMessage,
  publishOutbound,
  reactToMessage,
  sendOutbound,
  type OutboundInput,
} from './service';
import {
  assignableUsers,
  canSeeConversation,
  getThread,
  inboxCounts,
  listCannedReplies,
  listConversations,
  renderContext,
  templateOptions,
  threadMessages,
  type ConversationPage,
} from './queries';
import { INBOX_CHANNELS, type CannedReply, type Channel, type InboxCounts, type MessageItem, type TemplateOption, type ThreadData } from './types';

const channelZ = z.enum(['whatsapp', 'sms', 'email', 'instagram_dm', 'facebook_messenger', 'website_chat']);
const filterZ = z.object({
  view: z.enum(['mine', 'unassigned', 'all', 'closed']),
  channel: channelZ.nullish(),
  unreadOnly: z.boolean().optional(),
  q: z.string().max(100).nullish(),
});

async function guardConversation(tx: Parameters<typeof canSeeConversation>[0], session: Parameters<typeof canSeeConversation>[1], id: string): Promise<void> {
  if (!(await canSeeConversation(tx, session, id))) throw new ActionError('Conversation not found');
}

function asAction<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch((e: unknown) => {
    if (e instanceof MessagingError) throw new ActionError(e.message);
    throw e;
  });
}

// ---------- reads ----------
export const loadConversations = action(
  { module: 'inbox', perm: 'view', input: z.object({ filter: filterZ, cursor: z.string().nullish() }) },
  async ({ tx, session, input }): Promise<ConversationPage & { counts: InboxCounts }> => {
    const [page, counts] = await Promise.all([listConversations(tx, session, input.filter, input.cursor), inboxCounts(tx, session)]);
    return { ...page, counts };
  },
);

export const loadCounts = action({ module: 'inbox', perm: 'view', input: z.object({}) }, async ({ tx, session }): Promise<InboxCounts> => inboxCounts(tx, session));

export const loadThread = action(
  { module: 'inbox', perm: 'view', input: z.object({ id: z.uuid() }) },
  async ({ tx, session, input }): Promise<ThreadData & { templates: TemplateOption[] }> => {
    const t = await getThread(tx, session, input.id);
    if (!t) throw new ActionError('Conversation not found');
    const templates = t.conversation.channel === 'whatsapp' || t.conversation.channel === 'sms' ? await templateOptions(tx, t.conversation.channel, await renderContext(tx, session, input.id)) : [];
    return { ...t, templates };
  },
);

export const loadOlder = action(
  { module: 'inbox', perm: 'view', input: z.object({ id: z.uuid(), before: z.string() }) },
  async ({ tx, session, input }): Promise<{ messages: MessageItem[]; hasOlder: boolean }> => {
    await guardConversation(tx, session, input.id);
    return threadMessages(tx, input.id, input.before);
  },
);

export const loadInboxMeta = action(
  { module: 'inbox', perm: 'view', input: z.object({}) },
  async ({ tx }): Promise<{ canned: CannedReply[]; users: { id: string; fullName: string }[] }> => {
    const [canned, users] = await Promise.all([listCannedReplies(tx), assignableUsers(tx)]);
    return { canned, users };
  },
);

/** Lead record and leads list composer: find or open the lead's WhatsApp conversation. */
export const openLeadConversation = action(
  { module: 'inbox', perm: 'view', input: z.object({ leadId: z.string().min(1), channel: channelZ.default('whatsapp') }) },
  async ({ tx, session, input }): Promise<ThreadData & { templates: TemplateOption[]; orgId: string }> =>
    asAction(async () => {
      const lead = await resolveLead(tx, session, input.leadId);
      if (!lead) throw new ActionError('Lead not found');
      const conv = await conversationForLead(tx, session.orgId, lead.id, input.channel);
      const t = await getThread(tx, session, conv.id);
      if (!t) throw new ActionError('Conversation not found');
      const templates = await templateOptions(tx, input.channel, await renderContext(tx, session, conv.id));
      return { ...t, templates, orgId: session.orgId };
    }),
);

// ---------- writes ----------
const replyToId = z.uuid().optional();
const sendZ = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), conversationId: z.uuid(), body: z.string().trim().min(1).max(4096), aiDraft: z.boolean().optional(), replyToId }),
  z.object({ kind: z.literal('interactive'), conversationId: z.uuid(), replyToId, ...interactiveShape }).superRefine(checkInteractive),
  z.object({ kind: z.literal('note'), conversationId: z.uuid(), body: z.string().trim().min(1).max(4096) }),
  z.object({ kind: z.literal('template'), conversationId: z.uuid(), templateId: z.uuid() }),
  z.object({
    kind: z.literal('media'),
    conversationId: z.uuid(),
    key: z.string().min(1).max(300),
    mime: z.string().max(120),
    filename: z.string().max(200),
    caption: z.string().max(1024).optional(),
    replyToId,
  }),
]);

export const sendMessage = action(
  { module: 'inbox', perm: 'create', input: sendZ, audit: { action: 'send', entityType: 'messages' } },
  async ({ tx, session, input, setAudit }) =>
    asAction(async () => {
      await guardConversation(tx, session, input.conversationId);
      let payload: OutboundInput;
      if (input.kind === 'template') {
        const t = await approvedTemplate(tx, input.templateId);
        if (!t) throw new ActionError('That template is not approved');
        const ctx = await renderContext(tx, session, input.conversationId);
        const vars = t.variables as TemplateVariable[];
        payload = { kind: 'template', templateId: t.id, templateName: t.name, language: t.language, variables: templateParams(t.body, vars, ctx), renderedBody: renderTemplate(t.body, vars, ctx) };
      } else if (input.kind === 'media') {
        if (!input.key.startsWith(`inbox/${session.orgId}/`)) throw new ActionError('Attachment not found');
        const url = storage().url('private-docs', input.key, { expiresInSeconds: 3600 });
        payload = { kind: 'media', media: { key: input.key, url, mime: input.mime, filename: input.filename }, caption: input.caption, replyToId: input.replyToId };
      } else if (input.kind === 'interactive') payload = { kind: 'interactive', body: input.body, replyToId: input.replyToId, ...interactiveContent(input) };
      else payload = input;
      const r = await sendOutbound(tx, { orgId: session.orgId, userId: session.userId, fullName: session.fullName }, input.conversationId, payload);
      setAudit({ entityId: r.message.id, summary: `${input.kind === 'note' ? 'Internal note' : 'Message'} in conversation ${input.conversationId}` });
      after(() => publishOutbound(session.orgId, r));
      return r.message;
    }),
);

/** Attachments: stored privately under inbox/{orgId}/, sent as a signed link. Max 16 MB (WhatsApp's document limit). */
export async function uploadAttachment(form: FormData): Promise<ActionResult<{ key: string; mime: string; filename: string; url: string }>> {
  const s = await requireSession();
  if (!can(s, 'inbox', 'create')) return { ok: false, error: 'Not allowed' };
  const f = form.get('file');
  if (!(f instanceof File) || f.size === 0) return { ok: false, error: 'Pick a file' };
  if (f.size > 16 * 1024 * 1024) return { ok: false, error: 'Files up to 16 MB' };
  const safe = f.name.replace(/[^\w.\-]+/g, '_').slice(-80) || 'file';
  const key = `inbox/${s.orgId}/${crypto.randomUUID()}-${safe}`;
  const mime = f.type || 'application/octet-stream';
  await storage().put('private-docs', key, Buffer.from(await f.arrayBuffer()), { contentType: mime });
  return { ok: true, data: { key, mime, filename: f.name, url: storage().url('private-docs', key, { expiresInSeconds: 3600 }) } };
}

export const assignConversation = action(
  { module: 'inbox', perm: 'edit', input: z.object({ id: z.uuid(), userId: z.uuid().nullable() }), audit: { action: 'assign', entityType: 'conversations' } },
  async ({ tx, session, input, scope }) => {
    await guardConversation(tx, session, input.id);
    if (scope === 'own' && input.userId !== session.userId) throw new ActionError('You can only take conversations yourself. Ask a manager to reassign.');
    await tx.update(conversations).set({ assignedUserId: input.userId, updatedAt: new Date() }).where(eq(conversations.id, input.id));
    const c = (await conversationItem(tx, input.id))!;
    after(() => publishConversation(session.orgId, c));
    return c;
  },
);

export const setConversationStatus = action(
  { module: 'inbox', perm: 'edit', input: z.object({ id: z.uuid(), status: z.enum(['open', 'closed', 'snoozed', 'pending']), snoozeHours: z.number().int().min(1).max(720).optional() }) },
  async ({ tx, session, input }) => {
    await guardConversation(tx, session, input.id);
    await tx
      .update(conversations)
      .set({ status: input.status, snoozedUntil: input.status === 'snoozed' ? new Date(Date.now() + (input.snoozeHours ?? 24) * 3_600_000) : null, updatedAt: new Date() })
      .where(eq(conversations.id, input.id));
    const c = (await conversationItem(tx, input.id))!;
    after(() => publishConversation(session.orgId, c));
    return c;
  },
);

export const markConversationRead = action(
  { module: 'inbox', perm: 'view', input: z.object({ id: z.uuid() }) },
  async ({ tx, session, input }) => {
    await guardConversation(tx, session, input.id);
    const [prev] = await tx.select({ n: conversations.unreadCount }).from(conversations).where(eq(conversations.id, input.id)).limit(1);
    if (!prev?.n) return { id: input.id, changed: false };
    await tx.update(conversations).set({ unreadCount: 0 }).where(eq(conversations.id, input.id));
    const c = (await conversationItem(tx, input.id))!;
    const seen = c.channel === 'whatsapp' ? await lastRealInbound(tx, input.id) : null;
    after(async () => {
      await publishConversation(session.orgId, c);
      if (seen) await showBlueTicks(session.orgId, seen);
    });
    return { id: input.id, changed: true };
  },
);

/** React to a customer's WhatsApp message. The same emoji again takes it back. */
export const reactMessage = action(
  { module: 'inbox', perm: 'create', input: z.object({ messageId: z.uuid(), emoji: z.string().min(1).max(16).nullable() }) },
  async ({ tx, session, input }) =>
    asAction(async () => {
      const [m] = await tx.select({ conversationId: messages.conversationId }).from(messages).where(eq(messages.id, input.messageId)).limit(1);
      if (!m) throw new ActionError('Message not found');
      await guardConversation(tx, session, m.conversationId);
      await reactToMessage(tx, session.orgId, input.messageId, input.emoji);
      after(() => publishMessage(session.orgId, input.messageId));
      return { id: input.messageId };
    }),
);

/** Let the WhatsApp bot answer this chat again, or keep it out. */
export const setBotPaused = action(
  { module: 'inbox', perm: 'edit', input: z.object({ id: z.uuid(), paused: z.boolean() }) },
  async ({ tx, session, input }) => {
    await guardConversation(tx, session, input.id);
    await tx.update(conversations).set({ botPausedAt: input.paused ? new Date() : null }).where(eq(conversations.id, input.id));
    const c = (await conversationItem(tx, input.id))!;
    after(() => publishConversation(session.orgId, c));
    return c;
  },
);

export const createCannedReply = action(
  { module: 'inbox', perm: 'create', input: z.object({ title: z.string().trim().min(2).max(80), body: z.string().trim().min(1).max(2000), shortcut: z.string().trim().max(30).optional(), channel: channelZ.nullish() }), audit: { action: 'create', entityType: 'canned_replies' } },
  async ({ tx, session, input }): Promise<CannedReply> => {
    const [r] = await tx
      .insert(cannedReplies)
      .values({ organisationId: session.orgId, createdBy: session.userId, title: input.title, body: input.body, shortcut: input.shortcut?.replace(/^\//, '') || null, channel: input.channel ?? null })
      .returning({ id: cannedReplies.id, title: cannedReplies.title, shortcut: cannedReplies.shortcut, body: cannedReplies.body });
    return r!;
  },
);

export const aiDraft = action(
  { module: 'inbox', perm: 'create', input: z.object({ id: z.uuid() }) },
  async ({ tx, session, input }): Promise<{ text: string }> => {
    await guardConversation(tx, session, input.id);
    const ctx = await renderContext(tx, session, input.id);
    const { generateReplyDraft } = await import('@/modules/ai/replies/service');
    const r = await generateReplyDraft(tx, { orgId: session.orgId, userId: session.userId, conversationId: input.id, contactFirstName: ctx['contact.firstName'] ?? null, agentFirstName: ctx['agent.firstName'] ?? null });
    return { text: r.draft.text };
  },
);

// ---------- simulator (mock mode only) ----------
const SAMPLE_TEXT: Record<Channel, string> = {
  whatsapp: 'Hi, is the 2 BHK in Lokhandwala still available? (sample)',
  instagram_dm: 'PRICE for the sea view flat please (sample)',
  website_chat: 'Hello, I want to rent a 1 BHK near Andheri station. (sample)',
  email: 'Please share brochures for 3 BHK options in Andheri West. (sample)',
  sms: 'Call me about the flat. (sample)',
  facebook_messenger: 'Hi (sample)',
};

/** Fakes a customer message on any channel. Refused when LIVE_MODE=true; nothing is sent anywhere. */
export const simulateInbound = action(
  {
    module: 'inbox',
    perm: 'edit',
    input: z.object({ channel: channelZ, leadId: z.string().optional(), from: z.string().max(80).optional(), text: z.string().max(1000).optional(), name: z.string().max(80).optional() }),
  },
  async ({ tx, session, input, scope }): Promise<{ conversationId: string | null; queued: boolean }> => {
    if (process.env.LIVE_MODE === 'true') throw new ActionError('The simulator is off in live mode');
    if (scope === 'own' && !session.isSuperAdmin) throw new ActionError('Only managers can use the simulator');
    if (!INBOX_CHANNELS.includes(input.channel)) throw new ActionError('Unknown channel');
    const text = input.text?.trim() || SAMPLE_TEXT[input.channel];
    let from = input.from?.trim();
    let name = input.name;
    if (input.leadId) {
      const lead = await resolveLead(tx, session, input.leadId);
      if (!lead) throw new ActionError('Lead not found');
      const [c] = await tx.select({ phone: contacts.primaryPhone, wa: contacts.whatsappPhone, email: contacts.primaryEmail, name: contacts.fullName }).from(contacts).where(eq(contacts.id, lead.contactId)).limit(1);
      from = input.channel === 'email' ? (c?.email ?? undefined) : (c?.wa ?? c?.phone ?? undefined);
      name = c?.name;
    }
    if (input.channel === 'whatsapp') {
      const n = from ?? `+9190000${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`;
      await simulateInboundWhatsApp({ orgId: session.orgId, from: n, text, name: name ?? 'Sample WhatsApp user' });
      return { conversationId: null, queued: true };
    }
    if (input.channel === 'instagram_dm') {
      const r = await receiveInstagramDm(tx, { orgId: session.orgId, handle: from ?? `sample.user${Math.floor(Math.random() * 1000)}`, text, name });
      after(async () => {
        if (r.inbound) await publishInbound(session.orgId, r.inbound);
        if (r.autoReply) await publishOutbound(session.orgId, r.autoReply);
      });
      return { conversationId: r.inbound?.conversation.id ?? null, queued: false };
    }
    const address =
      from ?? (input.channel === 'email' ? `sample${Math.floor(Math.random() * 1000)}@example.com` : input.channel === 'sms' ? `+9190000${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}` : `visitor-${crypto.randomUUID().slice(0, 8)}`);
    const r = await ingestInbound(tx, {
      orgId: session.orgId,
      channel: input.channel,
      address,
      name: name ?? (input.channel === 'website_chat' ? 'Website visitor' : null),
      text,
      provider: 'mock',
      providerMessageId: `mock.${input.channel}.${crypto.randomUUID()}`,
    });
    if (r) after(() => publishInbound(session.orgId, r));
    return { conversationId: r?.conversation.id ?? null, queued: false };
  },
);

/** Whether this user may use the simulator (for showing the button). */
export async function simulatorAllowed(): Promise<boolean> {
  const s = await requireSession();
  const scope = scopeFor(s, 'inbox', 'edit');
  return process.env.LIVE_MODE !== 'true' && !!scope && (scope !== 'own' || s.isSuperAdmin);
}

export type { ConversationPage };
