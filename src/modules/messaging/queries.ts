// Inbox reads. Visibility: inbox scope 'all' sees everything; narrower scopes see conversations assigned within
// their scope, unassigned ones (so anyone can pick them up) and conversations on leads they can see.
import 'server-only';
import { and, asc, desc, eq, ilike, inArray, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { cannedReplies, contacts, conversations, leads, messages, messageTemplates, organisations, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { scopeFor, scopeWhere } from '@/lib/rbac';
import { leadVisibleWhere } from '@/modules/leads/detail/access';
import { botSettings, waAccount, waConfig } from '@/modules/whatsapp/connection';
import { renderTemplate, type RenderContext, type TemplateVariable } from './render';
import { toConversationItem, toMessageItem } from './service';
import type { CannedReply, Channel, ConversationItem, InboxCounts, InboxFilter, MessageItem, TemplateOption, ThreadData } from './types';

export const PAGE_SIZE = 60;
export const THREAD_PAGE = 80;

export function conversationVisibleWhere(tx: Tx, session: Session): SQL | undefined {
  const scope = scopeFor(session, 'inbox', 'view');
  if (!scope) return sql`false`;
  if (scope === 'all') return undefined;
  const visibleLeads = tx.select({ id: leads.id }).from(leads).where(leadVisibleWhere(session));
  return or(scopeWhere(session, 'inbox', 'view', conversations.assignedUserId), isNull(conversations.assignedUserId), inArray(conversations.leadId, visibleLeads));
}

function viewWhere(session: Session, f: InboxFilter): (SQL | undefined)[] {
  const w: (SQL | undefined)[] = [isNull(conversations.deletedAt)];
  if (f.view === 'closed') w.push(eq(conversations.status, 'closed'));
  else w.push(ne(conversations.status, 'closed'));
  if (f.view === 'mine') w.push(eq(conversations.assignedUserId, session.userId));
  if (f.view === 'unassigned') w.push(isNull(conversations.assignedUserId));
  if (f.channel) w.push(eq(conversations.channel, f.channel));
  if (f.unreadOnly) w.push(sql`${conversations.unreadCount} > 0`);
  const q = f.q?.trim();
  if (q) {
    const digits = q.replace(/\D/g, '');
    w.push(
      or(
        ilike(contacts.fullName, `%${q}%`),
        ilike(conversations.lastMessagePreview, `%${q}%`),
        ilike(leads.code, `${q}%`),
        digits.length >= 4 ? sql`${conversations.channelAddress} like ${'%' + digits + '%'}` : undefined,
      ),
    );
  }
  return w;
}

export interface ConversationPage {
  items: ConversationItem[];
  nextCursor: string | null;
}

/** Newest first, keyset paged on (last_message_at, id). */
export async function listConversations(tx: Tx, session: Session, f: InboxFilter, cursor?: string | null): Promise<ConversationPage> {
  const w = [...viewWhere(session, f), conversationVisibleWhere(tx, session)];
  if (cursor) {
    const [at, id] = cursor.split('|');
    w.push(sql`(coalesce(${conversations.lastMessageAt}, ${conversations.createdAt}), ${conversations.id}) < (${at}::timestamptz, ${id}::uuid)`);
  }
  const rows = await tx
    .select({ c: conversations, contactName: contacts.fullName, leadCode: leads.code, assignedName: users.fullName })
    .from(conversations)
    .leftJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(leads, eq(leads.id, conversations.leadId))
    .leftJoin(users, eq(users.id, conversations.assignedUserId))
    .where(and(...w))
    .orderBy(sql`coalesce(${conversations.lastMessageAt}, ${conversations.createdAt}) desc`, desc(conversations.id))
    .limit(PAGE_SIZE + 1);
  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => toConversationItem(r.c, r.contactName, r.leadCode, r.assignedName)),
    nextCursor: rows.length > PAGE_SIZE && last ? `${(last.c.lastMessageAt ?? last.c.createdAt).toISOString()}|${last.c.id}` : null,
  };
}

/** Conversations with unread messages, per view. */
export async function inboxCounts(tx: Tx, session: Session): Promise<InboxCounts> {
  const vis = conversationVisibleWhere(tx, session);
  const [r] = await tx
    .select({
      mine: sql<number>`count(*) filter (where ${conversations.assignedUserId} = ${session.userId})::int`,
      unassigned: sql<number>`count(*) filter (where ${conversations.assignedUserId} is null)::int`,
      all: sql<number>`count(*)::int`,
    })
    .from(conversations)
    .where(and(isNull(conversations.deletedAt), ne(conversations.status, 'closed'), sql`${conversations.unreadCount} > 0`, vis));
  return r ?? { mine: 0, unassigned: 0, all: 0 };
}

export async function canSeeConversation(tx: Tx, session: Session, id: string): Promise<boolean> {
  const [r] = await tx
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.id, id), isNull(conversations.deletedAt), conversationVisibleWhere(tx, session)))
    .limit(1);
  return !!r;
}

export async function threadMessages(tx: Tx, conversationId: string, before?: string | null): Promise<{ messages: MessageItem[]; hasOlder: boolean }> {
  const rows = await tx
    .select({ m: messages, sender: users.fullName, template: messageTemplates.name })
    .from(messages)
    .leftJoin(users, eq(users.id, messages.senderUserId))
    .leftJoin(messageTemplates, eq(messageTemplates.id, messages.templateId))
    .where(and(eq(messages.conversationId, conversationId), isNull(messages.deletedAt), before ? lt(messages.createdAt, new Date(before)) : undefined))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(THREAD_PAGE + 1);
  const page = rows.slice(0, THREAD_PAGE).reverse();
  const quotedIds = page.map((r) => r.m.replyToId).filter((x): x is string => !!x);
  const quoted = new Map(quotedIds.length ? (await tx.select().from(messages).where(inArray(messages.id, quotedIds))).map((m) => [m.id, m]) : []);
  return { messages: page.map((r) => toMessageItem(r.m, r.sender, r.template, r.m.replyToId ? quoted.get(r.m.replyToId) : null)), hasOlder: rows.length > THREAD_PAGE };
}

export async function getThread(tx: Tx, session: Session, conversationId: string): Promise<ThreadData | null> {
  const [r] = await tx
    .select({ c: conversations, contactName: contacts.fullName, dnc: contacts.doNotContact, leadCode: leads.code, assignedName: users.fullName })
    .from(conversations)
    .leftJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(leads, eq(leads.id, conversations.leadId))
    .leftJoin(users, eq(users.id, conversations.assignedUserId))
    .where(and(eq(conversations.id, conversationId), isNull(conversations.deletedAt), conversationVisibleWhere(tx, session)))
    .limit(1);
  if (!r) return null;
  const t = await threadMessages(tx, conversationId);
  const botEnabled = r.c.channel === 'whatsapp' && botSettings(waConfig(await waAccount(tx))).enabled;
  return { conversation: toConversationItem(r.c, r.contactName, r.leadCode, r.assignedName), messages: t.messages, hasOlder: t.hasOlder, doNotContact: !!r.dnc, botEnabled };
}

export async function listCannedReplies(tx: Tx, channel?: Channel | null): Promise<CannedReply[]> {
  return tx
    .select({ id: cannedReplies.id, title: cannedReplies.title, shortcut: cannedReplies.shortcut, body: cannedReplies.body })
    .from(cannedReplies)
    .where(and(isNull(cannedReplies.deletedAt), channel ? or(isNull(cannedReplies.channel), eq(cannedReplies.channel, channel)) : undefined))
    .orderBy(asc(cannedReplies.title))
    .limit(200);
}

export async function assignableUsers(tx: Tx): Promise<{ id: string; fullName: string }[]> {
  return tx
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(and(isNull(users.deletedAt), eq(users.isActive, true)))
    .orderBy(asc(users.fullName))
    .limit(300);
}

/** Field values a template can use: contact.*, lead.*, agent.*, org.* */
export async function renderContext(tx: Tx, session: Session, conversationId: string): Promise<RenderContext> {
  const [r] = await tx
    .select({ first: contacts.firstName, full: contacts.fullName, code: leads.code, org: organisations.name })
    .from(conversations)
    .leftJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(leads, eq(leads.id, conversations.leadId))
    .leftJoin(organisations, eq(organisations.id, conversations.organisationId))
    .where(eq(conversations.id, conversationId))
    .limit(1);
  const firstName = r?.first ?? r?.full?.split(' ')[0] ?? null;
  return {
    'contact.firstName': firstName,
    'contact.fullName': r?.full ?? null,
    'lead.code': r?.code ?? null,
    'agent.firstName': session.fullName.split(' ')[0] ?? session.fullName,
    'agent.fullName': session.fullName,
    'org.name': r?.org ?? session.orgName,
  };
}

/** Approved templates for a channel, with the preview filled for this conversation. */
export async function templateOptions(tx: Tx, channel: Channel, ctx?: RenderContext): Promise<TemplateOption[]> {
  const rows = await tx
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.channel, channel), eq(messageTemplates.approval, 'approved'), isNull(messageTemplates.deletedAt)))
    .orderBy(asc(messageTemplates.name))
    .limit(200);
  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    language: t.language,
    category: t.category,
    body: t.body,
    ...(ctx ? { preview: renderTemplate(t.body, t.variables as TemplateVariable[], ctx) } : {}),
  }));
}
