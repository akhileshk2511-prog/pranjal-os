'use client';
// Unified inbox: views (mine, unassigned, all, closed), channel and unread filters, virtualised list, thread with
// composer. New messages arrive over realtime (`org:{orgId}:inbox`). Keys: J/K move, R reply, A assign, E close.
import * as React from 'react';
import Link from 'next/link';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowLeft, Bot, CheckCircle2, ExternalLink, FlaskConical, Inbox, RotateCcw, Search, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { formatRelative } from '@/lib/format';
import { useRealtime } from '@/lib/realtime/client';
import { hasModifier, isTypingTarget } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';
import { assignConversation, loadConversations, loadCounts, loadOlder, loadThread, markConversationRead, reactMessage, setBotPaused, setConversationStatus, simulateInbound } from '../actions';
import {
  CHANNEL_LABEL,
  INBOX_CHANNELS,
  INBOX_CONVERSATION_EVENT,
  INBOX_MESSAGE_EVENT,
  INBOX_STATUS_EVENT,
  type CannedReply,
  type Channel,
  type ConversationItem,
  type InboxCounts,
  type InboxFilter,
  type InboxMessageEvent,
  type InboxStatusEvent,
  type InboxView,
  type MessageItem,
  type TemplateOption,
  type ThreadData,
} from '../types';
import { Composer, composerInputId } from './composer';
import { ThreadMessages } from './thread-messages';
import { upsertConversation, upsertMessage } from './inbox-store';

type Thread = ThreadData & { templates: TemplateOption[] };

export interface InboxInitial {
  items: ConversationItem[];
  nextCursor: string | null;
  counts: InboxCounts;
}

const VIEWS: { key: InboxView; label: string }[] = [
  { key: 'mine', label: 'Mine' },
  { key: 'unassigned', label: 'Unassigned' },
  { key: 'all', label: 'All' },
  { key: 'closed', label: 'Closed' },
];

export function ChannelBadge({ channel }: { channel: Channel }) {
  const v = channel === 'whatsapp' ? 'success' : channel === 'instagram_dm' ? 'accent' : channel === 'email' ? 'info' : channel === 'sms' ? 'warning' : 'brand';
  return <Badge variant={v}>{CHANNEL_LABEL[channel]}</Badge>;
}

export function InboxClient({
  orgId,
  me,
  ownScope,
  initialFilter,
  initial,
  initialSelected,
  canned,
  users,
  simulator,
}: {
  orgId: string;
  me: string;
  ownScope: boolean;
  initialFilter: InboxFilter;
  initial: InboxInitial;
  initialSelected: string | null;
  canned: CannedReply[];
  users: { id: string; fullName: string }[];
  simulator: boolean;
}) {
  const [filter, setFilter] = React.useState<InboxFilter>(initialFilter);
  const [items, setItems] = React.useState(initial.items);
  const [cursor, setCursor] = React.useState(initial.nextCursor);
  const [counts, setCounts] = React.useState(initial.counts);
  const [loading, setLoading] = React.useState(false);
  const [selected, setSelected] = React.useState<string | null>(initialSelected);
  const [threads, setThreads] = React.useState<Record<string, Thread>>({});
  const [q, setQ] = React.useState(initialFilter.q ?? '');
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [replyTo, setReplyTo] = React.useState<MessageItem | null>(null);
  const filterRef = React.useRef(filter);
  filterRef.current = filter;
  const first = React.useRef(true);

  // ---------- list ----------
  const reload = React.useCallback(async (f: InboxFilter) => {
    setLoading(true);
    const r = await loadConversations({ filter: f });
    setLoading(false);
    if (!r.ok) return void toast.error(r.error);
    if (filterRef.current !== f) return;
    setItems(r.data.items);
    setCursor(r.data.nextCursor);
    setCounts(r.data.counts);
  }, []);

  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void reload(filter);
  }, [filter, reload]);

  React.useEffect(() => {
    const t = setTimeout(() => {
      if ((filter.q ?? '') !== q) setFilter((f) => ({ ...f, q: q || null }));
    }, 250);
    return () => clearTimeout(t);
  }, [q, filter.q]);

  const loadMore = React.useCallback(async () => {
    if (!cursor || loading) return;
    setLoading(true);
    const r = await loadConversations({ filter, cursor });
    setLoading(false);
    if (!r.ok) return;
    setItems((prev) => [...prev, ...r.data.items.filter((x) => !prev.some((p) => p.id === x.id))]);
    setCursor(r.data.nextCursor);
  }, [cursor, loading, filter]);

  // ---------- thread ----------
  const openThread = React.useCallback(async (id: string) => {
    setSelected(id);
    const url = new URL(window.location.href);
    url.searchParams.set('c', id);
    window.history.replaceState(window.history.state, '', url);
    const r = await loadThread({ id });
    if (!r.ok) return void toast.error(r.error);
    setThreads((t) => ({ ...t, [id]: r.data }));
    if (r.data.conversation.unreadCount > 0) {
      setItems((list) => list.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)));
      void markConversationRead({ id }).then(() => loadCounts({}).then((c) => c.ok && setCounts(c.data)));
    }
  }, []);

  React.useEffect(() => {
    if (initialSelected) void openThread(initialSelected);
  }, [initialSelected, openThread]);

  const thread = selected ? threads[selected] : undefined;
  // R pressed before the thread loaded: focus the composer as soon as it mounts.
  const focusWhenReady = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (thread && focusWhenReady.current === thread.conversation.id) {
      focusWhenReady.current = null;
      requestAnimationFrame(() => document.getElementById(composerInputId(thread.conversation.id))?.focus());
    }
  }, [thread]);
  const conv = thread?.conversation ?? items.find((c) => c.id === selected);

  const patchThread = React.useCallback((id: string, fn: (t: Thread) => Thread) => {
    setThreads((all) => (all[id] ? { ...all, [id]: fn(all[id]) } : all));
  }, []);

  const onConversation = React.useCallback(
    (c: ConversationItem) => {
      // Narrow scopes only see their own, unassigned or already listed conversations live; the server list is the source of truth.
      setItems((list) => {
        if (ownScope && c.assignedUserId && c.assignedUserId !== me && !list.some((x) => x.id === c.id)) return list;
        return upsertConversation(list, c, filterRef.current, me);
      });
      patchThread(c.id, (t) => ({ ...t, conversation: c }));
    },
    [me, ownScope, patchThread],
  );

  const countsTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshCounts = React.useCallback(() => {
    if (countsTimer.current) clearTimeout(countsTimer.current);
    countsTimer.current = setTimeout(() => void loadCounts({}).then((r) => r.ok && setCounts(r.data)), 600);
  }, []);

  const selectedRef = React.useRef(selected);
  selectedRef.current = selected;
  useRealtime(`org:${orgId}:inbox`, (e) => {
    if (e.event === INBOX_MESSAGE_EVENT) {
      const d = e.data as InboxMessageEvent;
      const viewing = selectedRef.current === d.conversation.id && document.visibilityState === 'visible';
      const c = viewing && d.message.direction === 'inbound' ? { ...d.conversation, unreadCount: 0 } : d.conversation;
      onConversation(c);
      patchThread(d.conversation.id, (t) => ({ ...t, messages: upsertMessage(t.messages, d.message) }));
      if (viewing && d.message.direction === 'inbound') void markConversationRead({ id: d.conversation.id });
      refreshCounts();
    } else if (e.event === INBOX_STATUS_EVENT) {
      const d = e.data as InboxStatusEvent;
      patchThread(d.conversationId, (t) => ({
        ...t,
        messages: t.messages.map((m) =>
          m.id === d.messageId ? { ...m, status: d.status, error: d.error ?? m.error, readAt: d.status === 'read' ? d.at : m.readAt, deliveredAt: m.deliveredAt ?? (d.status === 'delivered' || d.status === 'read' ? d.at : null) } : m,
        ),
      }));
    } else if (e.event === INBOX_CONVERSATION_EVENT) {
      onConversation(e.data as ConversationItem);
      refreshCounts();
    }
  });

  const onSent = React.useCallback(
    (m: MessageItem) => {
      patchThread(m.conversationId, (t) => ({ ...t, messages: upsertMessage(t.messages, m) }));
    },
    [patchThread],
  );

  // ---------- actions ----------
  const startReply = React.useCallback((m: MessageItem) => {
    setReplyTo(m);
    document.getElementById(composerInputId(m.conversationId))?.focus();
  }, []);
  const react = React.useCallback(async (m: MessageItem, emoji: string | null) => {
    const r = await reactMessage({ messageId: m.id, emoji });
    if (!r.ok) return void toast.error(r.error);
    patchThread(m.conversationId, (t) => ({ ...t, messages: t.messages.map((x) => (x.id === m.id ? { ...x, reactions: { ...x.reactions, us: emoji ?? undefined } } : x)) }));
  }, [patchThread]);

  const toggleBot = React.useCallback(async () => {
    if (!conv) return;
    const r = await setBotPaused({ id: conv.id, paused: !conv.botPaused });
    if (!r.ok) return void toast.error(r.error);
    onConversation(r.data);
    toast.success(r.data.botPaused ? 'The bot will stay out of this chat' : 'The bot can answer this chat again');
  }, [conv, onConversation]);

  const assign = React.useCallback(
    async (userId: string | null) => {
      if (!selected) return;
      const r = await assignConversation({ id: selected, userId });
      if (!r.ok) return void toast.error(r.error);
      onConversation(r.data);
      toast.success(userId ? `Assigned to ${r.data.assignedName ?? 'teammate'}` : 'Unassigned');
    },
    [selected, onConversation],
  );

  const toggleClosed = React.useCallback(async () => {
    if (!conv) return;
    const status = conv.status === 'closed' ? 'open' : 'closed';
    const r = await setConversationStatus({ id: conv.id, status });
    if (!r.ok) return void toast.error(r.error);
    onConversation(r.data);
    toast.success(status === 'closed' ? 'Conversation closed' : 'Conversation reopened');
  }, [conv, onConversation]);

  const move = React.useCallback(
    (d: 1 | -1) => {
      if (!items.length) return;
      const i = selected ? items.findIndex((c) => c.id === selected) : -1;
      const next = items[Math.min(items.length - 1, Math.max(0, i + d))];
      if (next && next.id !== selected) void openThread(next.id);
    },
    [items, selected, openThread],
  );

  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || hasModifier(e) || isTypingTarget(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'j') move(1);
      else if (k === 'k') move(-1);
      else if (k === 'r' && selected) {
        const el = document.getElementById(composerInputId(selected));
        if (el) el.focus();
        else focusWhenReady.current = selected;
      }
      else if (k === 'a' && selected) setAssignOpen(true);
      else if (k === 'e' && selected) void toggleClosed();
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, selected, toggleClosed]);

  // ---------- render ----------
  const listRef = React.useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual returns non-memoisable functions by design
  const virtualizer = useVirtualizer({ count: items.length, getScrollElement: () => listRef.current, estimateSize: () => 76, overscan: 8 });
  const vItems = virtualizer.getVirtualItems();
  React.useEffect(() => {
    const last = vItems[vItems.length - 1];
    if (last && last.index >= items.length - 10) void loadMore();
  }, [vItems, items.length, loadMore]);

  async function simulate(channel: Channel) {
    const r = await simulateInbound({ channel, ...(conv?.leadId && channel === conv.channel ? { leadId: conv.leadId } : {}) });
    if (!r.ok) return void toast.error(r.error);
    toast.success(`Sample ${CHANNEL_LABEL[channel]} message ${r.data.queued ? 'on its way' : 'received'}`, { description: 'Simulated in mock mode. Nothing was sent.' });
  }

  return (
    <div className="grid h-[calc(100dvh-3.5rem)] min-h-0 grid-cols-1 md:grid-cols-[minmax(300px,360px)_1fr]" data-testid="inbox">
      <section aria-label="Conversations" className={cn('flex min-h-0 flex-col border-r border-border', selected && 'max-md:hidden')}>
        <div className="flex flex-col gap-2 border-b border-border p-3">
          <div className="flex items-center gap-2">
            <h1 className="text-h4 font-semibold">Inbox</h1>
            {simulator ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon-sm" variant="ghost" className="ml-auto" aria-label="Simulate a customer message" data-testid="simulate-menu">
                    <FlaskConical />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Simulate a customer message (mock)</DropdownMenuLabel>
                  {INBOX_CHANNELS.map((c) => (
                    <DropdownMenuItem key={c} onSelect={() => void simulate(c)} data-testid={`simulate-${c}`}>
                      {CHANNEL_LABEL[c]}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
          <div role="tablist" aria-label="Views" className="flex gap-1">
            {VIEWS.map((v) => {
              const n = v.key === 'closed' ? 0 : counts[v.key];
              return (
                <button
                  key={v.key}
                  role="tab"
                  aria-selected={filter.view === v.key}
                  onClick={() => setFilter((f) => ({ ...f, view: v.key }))}
                  className={cn('flex items-center gap-1 rounded-sm px-2 py-1 text-ui', filter.view === v.key ? 'bg-brand-50 font-medium text-brand-700 dark:bg-surface-raised dark:text-fg' : 'text-fg-muted hover:bg-neutral-50')}
                  data-testid={`view-${v.key}`}
                >
                  {v.label}
                  {n ? <span className="rounded-full bg-crimson-50 px-1.5 text-caption font-semibold text-crimson-700">{n}</span> : null}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-1">
            <FilterChip active={!filter.channel} onClick={() => setFilter((f) => ({ ...f, channel: null }))}>
              All channels
            </FilterChip>
            {INBOX_CHANNELS.map((c) => (
              <FilterChip key={c} active={filter.channel === c} onClick={() => setFilter((f) => ({ ...f, channel: f.channel === c ? null : c }))}>
                {CHANNEL_LABEL[c]}
              </FilterChip>
            ))}
            <FilterChip active={!!filter.unreadOnly} onClick={() => setFilter((f) => ({ ...f, unreadOnly: !f.unreadOnly }))}>
              Unread
            </FilterChip>
          </div>
          <label className="relative block">
            <span className="sr-only">Search conversations</span>
            <Search className="pointer-events-none absolute top-2.5 left-2 size-4 text-fg-muted" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, message or lead code"
              className="h-9 w-full rounded-md border border-border bg-surface pr-2 pl-8 text-ui focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none"
              data-testid="inbox-search"
            />
          </label>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-auto" data-testid="conversation-list">
          {items.length === 0 && !loading ? (
            <div className="flex flex-col items-center gap-2 p-8 text-center text-ui text-fg-muted">
              <Inbox className="size-6" aria-hidden />
              {filter.view === 'mine' ? 'Nothing assigned to you. Check Unassigned to pick up new chats.' : 'No conversations here yet.'}
            </div>
          ) : null}
          <ul role="listbox" aria-label="Conversations" style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {vItems.map((v) => {
              const c = items[v.index]!;
              const active = c.id === selected;
              return (
                <li
                  key={c.id}
                  role="option"
                  aria-selected={active}
                  data-index={v.index}
                  ref={virtualizer.measureElement}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${v.start}px)` }}
                >
                  <button
                    type="button"
                    onClick={() => void openThread(c.id)}
                    className={cn('flex w-full flex-col gap-0.5 border-b border-border px-3 py-2.5 text-left', active ? 'bg-brand-50 dark:bg-surface-raised' : 'hover:bg-neutral-50 dark:hover:bg-surface-raised')}
                    data-testid="conversation-row"
                    data-conversation-id={c.id}
                  >
                    <span className="flex items-center gap-2">
                      <span className={cn('min-w-0 flex-1 truncate text-ui', c.unreadCount ? 'font-semibold' : 'font-medium')}>{c.contactName}</span>
                      {c.lastMessageAt ? <time className="shrink-0 text-caption text-fg-muted" dateTime={c.lastMessageAt}>{formatRelative(c.lastMessageAt)}</time> : null}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={cn('min-w-0 flex-1 truncate text-caption', c.unreadCount ? 'text-fg' : 'text-fg-muted')} data-testid="conversation-preview">
                        {c.preview ?? ' '}
                      </span>
                      {c.unreadCount ? (
                        <span className="shrink-0 rounded-full bg-primary px-1.5 text-caption font-semibold text-primary-fg" aria-label={`${c.unreadCount} unread`} data-testid="unread-badge">
                          {c.unreadCount}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-1.5 text-caption text-fg-muted">
                      <ChannelBadge channel={c.channel} />
                      {c.leadCode ? <span>{c.leadCode}</span> : null}
                      <span className="ml-auto truncate">{c.assignedName ?? 'Unassigned'}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {loading ? <p className="p-3 text-center text-caption text-fg-muted">Loading</p> : null}
        </div>
      </section>

      <section aria-label="Conversation" className={cn('flex min-h-0 flex-col', !selected && 'max-md:hidden')}>
        {!conv ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-ui text-fg-muted">
            <Inbox className="size-8" aria-hidden />
            <p>Pick a conversation. J and K move through the list, R replies.</p>
          </div>
        ) : (
          <>
            <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
              <Button size="icon-sm" variant="ghost" className="md:hidden" onClick={() => setSelected(null)} aria-label="Back to conversations">
                <ArrowLeft />
              </Button>
              <div className="min-w-0 flex-1 basis-40">
                <h2 className="truncate text-ui font-semibold" data-testid="thread-title">
                  {conv.contactName}
                </h2>
                <p className="flex items-center gap-1.5 text-caption text-fg-muted">
                  <ChannelBadge channel={conv.channel} />
                  {conv.addressMasked ? <span>{conv.addressMasked}</span> : null}
                  {conv.status === 'closed' ? <Badge>Closed</Badge> : null}
                </p>
              </div>
              {conv.leadId ? (
                <Button asChild size="sm" variant="secondary">
                  <Link href={`/app/leads?panel=${conv.leadId}`} data-testid="open-lead">
                    <ExternalLink /> {conv.leadCode ?? 'Lead'}
                  </Link>
                </Button>
              ) : null}
              <DropdownMenu open={assignOpen} onOpenChange={setAssignOpen}>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="secondary" data-testid="assign-button" title="Assign (A)">
                    <UserPlus /> {conv.assignedName ?? 'Assign'}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-80 overflow-auto">
                  <DropdownMenuItem onSelect={() => void assign(me)}>Assign to me</DropdownMenuItem>
                  {!ownScope ? (
                    <>
                      <DropdownMenuItem onSelect={() => void assign(null)}>Unassign</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      {users.map((u) => (
                        <DropdownMenuItem key={u.id} onSelect={() => void assign(u.id)}>
                          {u.fullName}
                        </DropdownMenuItem>
                      ))}
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
              {thread?.botEnabled ? (
                <Button size="sm" variant={conv.botPaused ? 'secondary' : 'ghost'} onClick={() => void toggleBot()} data-testid="bot-toggle">
                  <Bot /> {conv.botPaused ? 'Resume bot' : 'Pause bot'}
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" onClick={() => void toggleClosed()} title={conv.status === 'closed' ? 'Reopen (E)' : 'Close (E)'} data-testid="close-button">
                {conv.status === 'closed' ? <RotateCcw /> : <CheckCircle2 />} {conv.status === 'closed' ? 'Reopen' : 'Close'}
              </Button>
            </header>
            <ThreadMessages
              key={conv.id}
              thread={thread}
              {...(conv.channel === 'whatsapp' && !thread?.doNotContact ? { onReply: startReply, onReact: (m: MessageItem, e: string | null) => void react(m, e) } : {})}
              onOlder={async () => {
                if (!thread?.messages[0]) return;
                const r = await loadOlder({ id: conv.id, before: thread.messages[0].createdAt });
                if (r.ok) patchThread(conv.id, (t) => ({ ...t, messages: [...r.data.messages, ...t.messages], hasOlder: r.data.hasOlder }));
              }}
            />
            {thread ? (
              <Composer
                key={`c-${conv.id}`}
                conversation={conv}
                templates={thread.templates}
                canned={canned}
                blockedReason={thread.doNotContact ? 'This contact asked not to be contacted. Internal notes only.' : null}
                onSent={onSent}
                replyTo={replyTo?.conversationId === conv.id ? replyTo : null}
                onClearReply={() => setReplyTo(null)}
              />
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn('rounded-full border px-2 py-0.5 text-caption', active ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-surface-raised dark:text-fg' : 'border-border text-fg-muted hover:bg-neutral-50')}
    >
      {children}
    </button>
  );
}
