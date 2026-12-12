'use client';
import { AlertCircle, Check, CheckCheck, Clock, FileText, Lock, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/format';
import type { MessageItem } from '../types';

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

export function MessageBubble({ m }: { m: MessageItem }) {
  const out = m.direction === 'outbound';
  return (
    <li className={cn('flex', out ? 'justify-end' : 'justify-start')} data-testid="message" data-direction={m.direction} data-note={m.isInternalNote || undefined}>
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
        {m.media.map((x, i) =>
          x.mime?.startsWith('image/') && x.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={x.url} alt={x.caption ?? x.filename ?? 'Attachment'} className="mb-1 max-h-60 rounded-sm" loading="lazy" />
          ) : (
            <a key={i} href={x.url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-1 underline-offset-2 hover:underline">
              <FileText className="size-4" aria-hidden /> {x.filename ?? 'Attachment'}
            </a>
          ),
        )}
        {m.body ? <p className="whitespace-pre-wrap break-words">{m.body}</p> : null}
        <p className="mt-1 flex items-center justify-end gap-1 text-caption text-fg-muted">
          {m.isAiDraft ? (
            <span className="inline-flex items-center gap-0.5" title="Drafted with AI, reviewed before sending">
              <Sparkles className="size-3" aria-hidden /> AI draft
            </span>
          ) : null}
          {out && !m.isInternalNote && m.senderName ? <span>{m.senderName}</span> : null}
          <time dateTime={m.createdAt}>{formatTime(m.createdAt)}</time>
          <StatusTicks m={m} />
        </p>
        {m.status === 'failed' && m.error ? <p className="mt-1 text-caption text-danger-text">{m.error}</p> : null}
      </div>
    </li>
  );
}
