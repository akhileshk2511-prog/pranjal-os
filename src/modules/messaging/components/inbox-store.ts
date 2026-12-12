// Pure list helpers for the inbox client (unit tested).
import type { ConversationItem, InboxFilter, MessageItem } from '../types';

export function sortKey(c: ConversationItem): string {
  return c.lastMessageAt ?? '';
}

/** Does a conversation belong in the list for this filter? (Search is server side; treat it as a match.) */
export function matchesFilter(c: ConversationItem, f: InboxFilter, me: string): boolean {
  if (f.view === 'closed' ? c.status !== 'closed' : c.status === 'closed') return false;
  if (f.view === 'mine' && c.assignedUserId !== me) return false;
  if (f.view === 'unassigned' && c.assignedUserId) return false;
  if (f.channel && c.channel !== f.channel) return false;
  if (f.unreadOnly && c.unreadCount === 0) return false;
  return true;
}

/** Insert or replace, newest first; drop it when it no longer matches. */
export function upsertConversation(list: ConversationItem[], c: ConversationItem, f: InboxFilter, me: string): ConversationItem[] {
  const rest = list.filter((x) => x.id !== c.id);
  if (!matchesFilter(c, f, me)) return rest;
  const k = sortKey(c);
  const i = rest.findIndex((x) => sortKey(x) <= k);
  if (i === -1) return [...rest, c];
  return [...rest.slice(0, i), c, ...rest.slice(i)];
}

/** Append or replace a message by id, keeping time order. */
export function upsertMessage(list: MessageItem[], m: MessageItem): MessageItem[] {
  const i = list.findIndex((x) => x.id === m.id);
  if (i >= 0) {
    const next = list.slice();
    next[i] = m;
    return next;
  }
  const out = [...list, m];
  if (list.length && list[list.length - 1]!.createdAt > m.createdAt) out.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  return out;
}
