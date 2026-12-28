'use client';
import { AlertCircle, Bot, Check, CheckCheck, Clock, FileText, List, Lock, Reply, SmilePlus, Sparkles } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/format';
import { isBotMessage, type MessageItem, type MessageMedia } from '../types';

export function StatusTicks({ m }: { m: MessageItem }) {
  if (m.direction !== 'outbound' || m.isInternalNote) return null;
  const label = m.status === 'read' ? 'Read' : m.status === 'delivered' ? 'Delivered' : m.status === 'sent' ? 'Sent' : m.status === 'failed' ? 'Failed' : 'Sending';
  const Icon = m.status === 'read' || m.status === 'delivered' ? CheckCheck : m.status === 'sent' ? Check : m.status === 'failed' ? AlertCircle : Clock;
  return (
    <span className={cn('inline-flex items-center', m.status === 'read' ? 'text-info' : m.status === 'failed' ? 'text-danger' : 'text-fg-muted')} title={m.error ?? label} data-status={m.status}>
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

const EMOJI = ['👍', '❤️', '🙏', '😊', '🎉', '👀'];

export interface BubbleActions {
  onReply?: (m: MessageItem) => void;
  /** Null takes our reaction back. */
  onReact?: (m: MessageItem, emoji: string | null) => void;
}

function MediaView({ x }: { x: MessageMedia }) {
  const kind = x.mime?.split('/')[0];
  const name = x.filename ?? (kind === 'image' ? 'Photo' : kind === 'video' ? 'Video' : kind === 'audio' ? 'Voice message' : 'Attachment');
  if (x.state) {
    return (
      <p className="mb-1 flex items-center gap-1 text-fg-muted" data-testid={`media-${x.state}`}>
        <FileText className="size-4" aria-hidden /> {name}: {x.state === 'loading' ? 'downloading' : 'could not be fetched from WhatsApp. Ask them to send it again.'}
      </p>
    );
  }
  if (kind === 'image' && x.url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={x.url} alt={x.caption ?? name} className="mb-1 max-h-60 rounded-sm" loading="lazy" />;
  }
  if (kind === 'audio' && x.url) return <audio controls preload="none" src={x.url} aria-label={name} className="mb-1 h-10 w-64 max-w-full" />;
  if (kind === 'video' && x.url) return <video controls preload="metadata" src={x.url} aria-label={name} className="mb-1 max-h-72 max-w-full rounded-sm" />;
  return (
    <a href={x.url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-1 underline-offset-2 hover:underline">
      <FileText className="size-4" aria-hidden /> {name}
    </a>
  );
}

export function MessageBubble({ m, onReply, onReact }: { m: MessageItem } & BubbleActions) {
  const out = m.direction === 'outbound';
  const reactions = [m.reactions.customer, m.reactions.us].filter(Boolean);
  const actions = m.isInternalNote ? null : (
    <span className={cn('flex shrink-0 items-center self-center text-fg-muted opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100', out ? 'order-first mr-1' : 'ml-1')}>
      {onReply ? (
        <button type="button" onClick={() => onReply(m)} aria-label="Reply to this message" className="rounded-sm p-1 hover:bg-neutral-100 dark:hover:bg-surface-raised">
          <Reply className="size-4" aria-hidden />
        </button>
      ) : null}
      {onReact && !out ? (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="React to this message" className="rounded-sm p-1 hover:bg-neutral-100 dark:hover:bg-surface-raised">
            <SmilePlus className="size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="flex min-w-0 gap-0.5 p-1">
            {EMOJI.map((e) => (
              <DropdownMenuItem key={e} className={cn('px-2 text-body', m.reactions.us === e && 'bg-brand-50 dark:bg-surface-raised')} aria-label={m.reactions.us === e ? `Take back ${e}` : `React with ${e}`} onSelect={() => onReact(m, m.reactions.us === e ? null : e)}>
                {e}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </span>
  );
  return (
    <li className={cn('group flex', out ? 'justify-end' : 'justify-start')} data-testid="message" data-direction={m.direction} data-note={m.isInternalNote || undefined}>
      <div
        className={cn(
          'max-w-[78%] rounded-md px-3 py-2 text-ui shadow-xs',
          m.isInternalNote
            ? 'border border-dashed border-warning/50 bg-warning/10 text-fg'
            : out
              ? 'bg-brand-50 text-fg dark:bg-brand-800 dark:text-brand-50'
              : 'border border-border bg-surface text-fg',
        )}
      >
        {m.isInternalNote ? (
          <p className="mb-1 inline-flex items-center gap-1 text-caption font-medium text-warning-text">
            <Lock className="size-3" aria-hidden /> Internal note{m.senderName ? `, ${m.senderName}` : ''}
          </p>
        ) : null}
        {m.templateName ? <p className="mb-1 text-caption font-medium text-fg-muted">Template: {m.templateName}</p> : null}
        {m.replyTo ? (
          <p className="mb-1 border-l-2 border-brand-500 pl-2 text-caption text-fg-muted" data-testid="quoted">
            <span className="block font-medium">{m.replyTo.from === 'us' ? 'You' : 'Customer'}</span>
            <span className="line-clamp-2">{m.replyTo.text}</span>
          </p>
        ) : null}
        {m.media.map((x, i) => (
          <MediaView key={i} x={x} />
        ))}
        {m.body ? <p className="whitespace-pre-wrap break-words">{m.body}</p> : null}
        {m.interactive ? (
          <div className="mt-2 border-t border-border pt-1.5 text-caption" data-testid="interactive">
            {m.interactive.button ? (
              <p className="flex items-center gap-1 font-medium">
                <List className="size-3.5" aria-hidden /> {m.interactive.button}
              </p>
            ) : null}
            <ul className={cn('mt-1 flex flex-wrap gap-1', m.interactive.button && 'flex-col')}>
              {m.interactive.options.map((o) => (
                <li key={o.id} className="rounded-sm border border-border px-2 py-0.5">
                  {o.title}
                  {o.description ? <span className="text-fg-muted">, {o.description}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="mt-1 flex items-center justify-end gap-1 text-caption text-fg-muted">
          {isBotMessage(m) ? (
            <span className="inline-flex items-center gap-0.5" title="Sent by the WhatsApp bot">
              <Bot className="size-3" aria-hidden /> Bot
            </span>
          ) : m.isAiDraft ? (
            <span className="inline-flex items-center gap-0.5" title="Drafted with AI, reviewed before sending">
              <Sparkles className="size-3" aria-hidden /> AI draft
            </span>
          ) : null}
          {out && !m.isInternalNote && m.senderName ? <span>{m.senderName}</span> : null}
          <time dateTime={m.createdAt}>{formatTime(m.createdAt)}</time>
          <StatusTicks m={m} />
        </p>
        {m.status === 'failed' && m.error ? <p className="mt-1 text-caption text-danger-text">{m.error}</p> : null}
        {reactions.length ? (
          <p className="mt-1 text-ui" data-testid="reactions" aria-label={`Reactions: ${reactions.join(' ')}`}>
            {reactions.join(' ')}
          </p>
        ) : null}
      </div>
      {onReply || onReact ? actions : null}
    </li>
  );
}
