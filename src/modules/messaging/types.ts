// Messaging shared types (client and server safe). Unified inbox: WhatsApp, Instagram DM, website chat, email, SMS.
import type { messageChannel, messageStatus, conversationStatus } from '@/db/schema';

export type Channel = (typeof messageChannel.enumValues)[number];
export type MessageStatus = (typeof messageStatus.enumValues)[number];
export type ConversationStatus = (typeof conversationStatus.enumValues)[number];

export const INBOX_CHANNELS: Channel[] = ['whatsapp', 'instagram_dm', 'website_chat', 'email', 'sms'];

export const CHANNEL_LABEL: Record<Channel, string> = {
  whatsapp: 'WhatsApp',
  instagram_dm: 'Instagram',
  website_chat: 'Website chat',
  email: 'Email',
  sms: 'SMS',
  facebook_messenger: 'Messenger',
};

export type InboxView = 'mine' | 'unassigned' | 'all' | 'closed';

export interface InboxFilter {
  view: InboxView;
  channel?: Channel | null;
  unreadOnly?: boolean;
  q?: string | null;
}

export interface ConversationItem {
  id: string;
  channel: Channel;
  status: ConversationStatus;
  contactId: string | null;
  contactName: string;
  /** Masked phone, email or handle. The full number never reaches the browser. */
  addressMasked: string | null;
  leadId: string | null;
  leadCode: string | null;
  assignedUserId: string | null;
  assignedName: string | null;
  lastMessageAt: string | null;
  lastInboundAt: string | null;
  preview: string | null;
  unreadCount: number;
  /** The WhatsApp bot handed this chat to a person. */
  botPaused: boolean;
}

/** WhatsApp's limits for reply buttons and menu choices. */
export const MAX_BUTTONS = 3;
export const MAX_ROWS = 10;

export interface MessageMedia {
  url?: string;
  mime?: string;
  caption?: string;
  filename?: string;
  /** A customer's file on its way from WhatsApp, or one that could not be fetched. */
  state?: 'loading' | 'failed';
}

export interface MessageItem {
  id: string;
  conversationId: string;
  direction: 'inbound' | 'outbound';
  body: string | null;
  media: MessageMedia[];
  isInternalNote: boolean;
  isAiDraft: boolean;
  status: MessageStatus;
  senderUserId: string | null;
  senderName: string | null;
  templateName: string | null;
  error: string | null;
  replyTo: { id: string; text: string; from: 'customer' | 'us' } | null;
  reactions: { customer?: string; us?: string };
  interactive: { button?: string; options: { id: string; title: string; description?: string }[] } | null;
  createdAt: string;
  deliveredAt: string | null;
  readAt: string | null;
}

export interface InboxCounts {
  mine: number;
  unassigned: number;
  all: number;
}

export interface CannedReply {
  id: string;
  title: string;
  shortcut: string | null;
  body: string;
}

export interface TemplateOption {
  id: string;
  name: string;
  language: string;
  category: string;
  body: string;
  /** Body with variables filled for this lead, for the preview. */
  preview?: string;
}

export interface ThreadData {
  conversation: ConversationItem;
  messages: MessageItem[];
  hasOlder: boolean;
  doNotContact: boolean;
  /** The WhatsApp bot is switched on for the organisation. */
  botEnabled: boolean;
}

/** An AI reply with no sender was sent by the WhatsApp bot, not by a person. */
export const isBotMessage = (m: Pick<MessageItem, 'direction' | 'isAiDraft' | 'isInternalNote' | 'senderUserId'>): boolean =>
  m.direction === 'outbound' && m.isAiDraft && !m.isInternalNote && !m.senderUserId;

/** Realtime: topic `org:{orgId}:inbox`. */
export const INBOX_MESSAGE_EVENT = 'inbox.message';
export const INBOX_STATUS_EVENT = 'inbox.status';
export const INBOX_CONVERSATION_EVENT = 'inbox.conversation';

export interface InboxMessageEvent {
  conversation: ConversationItem;
  message: MessageItem;
}
export interface InboxStatusEvent {
  conversationId: string;
  messageId: string;
  status: MessageStatus;
  at: string;
  error?: string | null;
}

const RANK: Record<MessageStatus, number> = { queued: 0, sent: 1, delivered: 2, read: 3, received: 3, failed: 4 };
/** Receipts can arrive out of order; never move a tick backwards (failed always wins). */
export function nextStatus(current: MessageStatus, incoming: MessageStatus): MessageStatus {
  if (incoming === 'failed') return 'failed';
  if (current === 'failed') return current;
  return RANK[incoming] > RANK[current] ? incoming : current;
}
