'use client';
import * as React from 'react';
import {
  ArrowRightLeft, Bot, CalendarCheck, CheckSquare, FileText, GitMerge, Inbox, IndianRupee, Mail, MessageCircle, MessageSquare,
  Phone, PhoneIncoming, PhoneMissed, Pin, PinOff, Send, Eye, Settings2, StickyNote, UserCheck, Camera, Handshake, Home, Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ActivityType, TimelineItem } from '../types';

const ICONS: Record<ActivityType, React.ComponentType<{ className?: string }>> = {
  call: Phone, whatsapp: MessageCircle, sms: MessageSquare, email: Mail, instagram: Camera, note: StickyNote,
  task: CheckSquare, visit: CalendarCheck, stage_change: ArrowRightLeft, assignment: UserCheck, listing_shared: Send,
  listing_opened: Eye, document: FileText, payment: IndianRupee, enquiry: Inbox, merge: GitMerge, offer: Handshake,
  lease_event: Home, deposit_event: Wallet, ai: Bot, system: Settings2, field_change: Settings2,
};

const TONE: Partial<Record<ActivityType, string>> = {
  call: 'bg-brand-50 text-brand-700', whatsapp: 'bg-success/10 text-success-text', note: 'bg-warning/10 text-warning-text',
  visit: 'bg-crimson-50 text-crimson-700', enquiry: 'bg-info/10 text-info-text', stage_change: 'bg-neutral-100 text-neutral-700',
};

function duration(sec: unknown): string | null {
  if (typeof sec !== 'number' || sec <= 0) return null;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}m ${s.toString().padStart(2, '0')}s` : `${s}s`;
}

/** Renders note text with @mentions highlighted. */
function NoteBody({ body, mentionNames }: { body: string; mentionNames: string[] }) {
  if (!mentionNames.length) return <>{body}</>;
  const esc = mentionNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(@(?:${esc.join('|')}))`, 'gi');
  return (
    <>
      {body.split(re).map((part, i) =>
        re.test(part) && part.startsWith('@') ? (
          <span key={i} className="rounded-xs bg-brand-50 px-0.5 font-medium text-brand-700">{part}</span>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

export function ActivityItem({
  item,
  mentionNames = [],
  onPin,
  pending,
}: {
  item: TimelineItem;
  mentionNames?: string[];
  onPin?: (item: TimelineItem, pinned: boolean) => void;
  pending?: boolean;
}) {
  const meta = item.meta as Record<string, unknown>;
  const Icon =
    item.type === 'call' && meta.direction === 'inbound'
      ? PhoneIncoming
      : item.type === 'call' && (meta.outcome === 'no_answer' || meta.status === 'missed')
        ? PhoneMissed
        : ICONS[item.type] ?? Settings2;
  const pinnable = item.type === 'note' || item.type === 'call' || item.type === 'visit';
  const dur = duration(meta.durationSec);
  return (
    <li
      className={cn('group relative flex gap-3 py-2.5', pending && 'opacity-60')}
      data-testid="timeline-item"
      data-activity-id={item.id}
      data-type={item.type}
    >
      <span className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full', TONE[item.type] ?? 'bg-neutral-100 text-neutral-700')} aria-hidden>
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <p className="text-ui font-medium">{item.title}</p>
          {item.isPinned ? <Badge variant="warning" className="gap-1"><Pin className="size-3" aria-hidden />Pinned</Badge> : null}
          {meta.reEngaged ? <Badge variant="accent">Re-engaged</Badge> : null}
          {dur ? <span className="text-caption text-fg-muted tabular-nums">{dur}</span> : null}
        </div>
        {item.body ? (
          <p className="mt-0.5 whitespace-pre-wrap break-words text-ui text-fg">
            {item.type === 'note' ? <NoteBody body={item.body} mentionNames={mentionNames} /> : item.body}
          </p>
        ) : null}
        {item.type === 'call' && typeof meta.recordingUrl === 'string' ? (
          <audio controls preload="none" src={meta.recordingUrl} className="mt-1.5 h-8 w-full max-w-sm" aria-label="Call recording" />
        ) : null}
        {item.type === 'call' && typeof meta.aiSummary === 'string' ? (
          <p className="mt-1 rounded-sm bg-neutral-50 px-2 py-1 text-caption text-fg-muted dark:bg-surface-raised">
            <Bot className="mr-1 inline size-3" aria-hidden />
            {meta.aiSummary}
          </p>
        ) : null}
        <p className="mt-0.5 text-caption text-fg-muted">
          {formatTime(item.occurredAt)}
          {item.actorName ? ` · ${item.actorName}` : ''}
          {pending ? ' · Saving' : ''}
        </p>
      </div>
      {pinnable && onPin && !pending ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          aria-label={item.isPinned ? 'Unpin' : 'Pin to top'}
          onClick={() => onPin(item, !item.isPinned)}
        >
          {item.isPinned ? <PinOff /> : <Pin />}
        </Button>
      ) : null}
    </li>
  );
}
