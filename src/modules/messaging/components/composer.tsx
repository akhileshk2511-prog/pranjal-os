'use client';
// Reply composer shared by the inbox thread and the lead's WhatsApp dialog.
// Enter sends, Shift+Enter adds a line, "/" opens canned replies, the lock button switches to an internal note.
// WhatsApp outside the 24 hour window: free text is disabled and the template picker takes over.
import * as React from 'react';
import { FileText, List, Lock, Paperclip, Send, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { isWindowOpen, windowLabel } from '@/integrations/whatsapp/window';
import { aiDraft, sendMessage, uploadAttachment } from '../actions';
import { ChoicesForm } from './choices-form';
import type { CannedReply, ConversationItem, MessageItem, TemplateOption } from '../types';

export const composerInputId = (conversationId: string) => `inbox-composer-${conversationId}`;

export function Composer({
  conversation,
  templates,
  canned,
  blockedReason,
  onSent,
  replyTo = null,
  onClearReply,
  compact = false,
}: {
  conversation: ConversationItem;
  templates: TemplateOption[];
  canned: CannedReply[];
  blockedReason?: string | null;
  onSent: (m: MessageItem) => void;
  /** The message being quoted (WhatsApp). */
  replyTo?: MessageItem | null;
  onClearReply?: () => void;
  compact?: boolean;
}) {
  const [text, setText] = React.useState('');
  const [note, setNote] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [isAi, setIsAi] = React.useState(false);
  const [slash, setSlash] = React.useState<{ q: string; i: number } | null>(null);
  const [tplOpen, setTplOpen] = React.useState(false);
  const [choicesOpen, setChoicesOpen] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const areaRef = React.useRef<HTMLTextAreaElement>(null);
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const wa = conversation.channel === 'whatsapp';
  const windowOpen = !wa || isWindowOpen(conversation.lastInboundAt, now);
  const freeTextBlocked = !note && (!windowOpen || !!blockedReason);
  const canTemplate = (wa || conversation.channel === 'sms') && !blockedReason;

  const matches = React.useMemo(() => {
    if (!slash) return [];
    const q = slash.q.toLowerCase();
    return canned.filter((c) => !q || c.title.toLowerCase().includes(q) || (c.shortcut ?? '').toLowerCase().startsWith(q)).slice(0, 8);
  }, [slash, canned]);

  async function submit(payload: Parameters<typeof sendMessage>[0]) {
    setBusy(true);
    const r = await sendMessage(payload);
    setBusy(false);
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    onSent(r.data);
    onClearReply?.();
    return true;
  }

  async function sendText() {
    const body = text.trim();
    if (!body || busy) return;
    if (freeTextBlocked) return void toast.error(blockedReason ?? 'The 24 hour window is closed. Pick a template.');
    const ok = await submit(note ? { kind: 'note', conversationId: conversation.id, body } : { kind: 'text', conversationId: conversation.id, body, aiDraft: isAi, replyToId: replyTo?.id });
    if (ok) {
      setText('');
      setIsAi(false);
    }
  }

  function pickCanned(c: CannedReply) {
    const el = areaRef.current;
    const before = text.slice(0, text.lastIndexOf('/'));
    const next = `${before}${c.body}`;
    setText(next);
    setSlash(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next.length, next.length);
    });
  }

  function onChange(v: string) {
    setText(v);
    const m = /(^|\s)\/([\w-]*)$/.exec(v);
    setSlash(m ? { q: m[2] ?? '', i: 0 } : null);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (slash && matches.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const d = e.key === 'ArrowDown' ? 1 : -1;
        setSlash({ ...slash, i: (slash.i + d + matches.length) % matches.length });
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pickCanned(matches[slash.i]!);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlash(null);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendText();
    }
    if (e.key === 'Escape') (e.target as HTMLElement).blur();
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (freeTextBlocked) return void toast.error('Attachments need an open window. Send a template first.');
    setBusy(true);
    const fd = new FormData();
    fd.set('file', f);
    const up = await uploadAttachment(fd);
    setBusy(false);
    if (!up.ok) return void toast.error(up.error);
    await submit({ kind: 'media', conversationId: conversation.id, key: up.data.key, mime: up.data.mime, filename: up.data.filename, caption: text.trim() || undefined, replyToId: replyTo?.id });
    setText('');
  }

  async function draft() {
    setBusy(true);
    const r = await aiDraft({ id: conversation.id });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setText(r.data.text);
    setIsAi(true);
    setNote(false);
    areaRef.current?.focus();
  }

  return (
    <div className={cn('border-t border-border bg-surface', compact ? 'p-2' : 'p-3')} data-testid="composer">
      {wa ? (
        <p className={cn('mb-1.5 text-caption', windowOpen ? 'text-fg-muted' : 'text-warning-text')} data-testid="window-label">
          {windowLabel(conversation.lastInboundAt, now)}
        </p>
      ) : null}
      {blockedReason ? <p className="mb-1.5 text-caption text-danger-text">{blockedReason}</p> : null}
      {replyTo && !note ? (
        <div className="mb-1.5 flex items-start gap-2 border-l-2 border-brand-500 bg-neutral-50 px-2 py-1 text-caption dark:bg-surface-raised" data-testid="replying-to">
          <p className="min-w-0 flex-1 truncate">
            <span className="font-medium">Replying to: </span>
            {replyTo.body || replyTo.media[0]?.filename || 'attachment'}
          </p>
          <button type="button" onClick={onClearReply} aria-label="Stop replying to this message">
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      ) : null}
      <div className="relative">
        {slash && matches.length ? (
          <ul role="listbox" aria-label="Canned replies" className="absolute bottom-full left-0 z-20 mb-1 max-h-64 w-full overflow-auto rounded-md border border-border bg-surface p-1 shadow-md">
            {matches.map((c, i) => (
              <li key={c.id} role="option" aria-selected={i === slash.i}>
                <button
                  type="button"
                  className={cn('w-full rounded-sm px-2 py-1.5 text-left text-ui', i === slash.i ? 'bg-brand-50 dark:bg-surface-raised' : 'hover:bg-neutral-50')}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickCanned(c);
                  }}
                >
                  <span className="font-medium">{c.title}</span>
                  {c.shortcut ? <span className="ml-2 text-caption text-fg-muted">/{c.shortcut}</span> : null}
                  <span className="block truncate text-caption text-fg-muted">{c.body}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <label htmlFor={composerInputId(conversation.id)} className="sr-only">
          {note ? 'Internal note' : 'Reply'}
        </label>
        <textarea
          id={composerInputId(conversation.id)}
          ref={areaRef}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          rows={compact ? 2 : 3}
          disabled={busy}
          placeholder={
            note ? 'Internal note, only your team sees this' : freeTextBlocked ? (blockedReason ?? 'Window closed. Send a template to restart the chat.') : 'Type a reply. / for canned replies, Enter to send'
          }
          className={cn(
            'w-full resize-none rounded-md border px-3 py-2 text-ui focus:outline-none focus:ring-2',
            note ? 'border-warning/50 bg-warning/5 focus:ring-warning/30' : 'border-border bg-surface focus:border-brand-500 focus:ring-brand-500/20',
          )}
          data-testid="composer-input"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Button type="button" size="sm" variant={note ? 'subtle' : 'ghost'} aria-pressed={note} onClick={() => setNote((v) => !v)} title="Internal note">
          <Lock /> Note
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => fileRef.current?.click()} disabled={busy || note} title="Attach a file">
          <Paperclip /> <span className="max-sm:sr-only">Attach</span>
        </Button>
        <input ref={fileRef} type="file" className="hidden" onChange={(e) => void onFile(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
        {canTemplate ? (
          <Popover open={tplOpen} onOpenChange={setTplOpen}>
            <PopoverTrigger asChild>
              <Button type="button" size="sm" variant={windowOpen ? 'ghost' : 'subtle'} disabled={busy} data-testid="template-button">
                <FileText /> Template
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-96 p-1">
              <TemplateList
                templates={templates}
                onPick={async (t) => {
                  const ok = await submit({ kind: 'template', conversationId: conversation.id, templateId: t.id });
                  if (ok) setTplOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
        ) : null}
        {wa && !note ? (
          <Popover open={choicesOpen} onOpenChange={setChoicesOpen}>
            <PopoverTrigger asChild>
              <Button type="button" size="sm" variant="ghost" disabled={busy || freeTextBlocked} title="Ask with buttons or a menu" data-testid="choices-button">
                <List /> <span className="max-sm:sr-only">Buttons</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="max-h-[70dvh] w-80 overflow-auto">
              <ChoicesForm
                initialBody={text}
                busy={busy}
                onSend={async (v) => {
                  const ok = await submit({ kind: 'interactive', conversationId: conversation.id, replyToId: replyTo?.id, ...v });
                  if (ok) {
                    setChoicesOpen(false);
                    setText('');
                  }
                }}
              />
            </PopoverContent>
          </Popover>
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={() => void draft()} disabled={busy || !!blockedReason} title="Draft a reply with AI">
          <Sparkles /> <span className="max-sm:sr-only">AI draft</span>
        </Button>
        <Button type="button" size="sm" className="ml-auto" onClick={() => void sendText()} disabled={busy || !text.trim() || freeTextBlocked} data-testid="send-button">
          <Send /> {note ? 'Add note' : 'Send'}
        </Button>
      </div>
    </div>
  );
}

export function TemplateList({ templates, onPick }: { templates: TemplateOption[]; onPick: (t: TemplateOption) => void | Promise<void> }) {
  const [sel, setSel] = React.useState<string | null>(templates[0]?.id ?? null);
  if (!templates.length) {
    return <p className="p-3 text-ui text-fg-muted">No approved templates yet. Add one under Templates and get it approved.</p>;
  }
  const t = templates.find((x) => x.id === sel) ?? templates[0]!;
  return (
    <div className="flex flex-col gap-1" data-testid="template-list">
      <ul className="max-h-48 overflow-auto">
        {templates.map((x) => (
          <li key={x.id}>
            <button type="button" onClick={() => setSel(x.id)} className={cn('w-full rounded-sm px-2 py-1.5 text-left text-ui', x.id === t.id ? 'bg-brand-50 dark:bg-surface-raised' : 'hover:bg-neutral-50')}>
              <span className="font-medium">{x.name}</span> <span className="text-caption text-fg-muted">{x.category}, {x.language}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="whitespace-pre-wrap rounded-sm bg-neutral-50 p-2 text-caption dark:bg-surface-raised">{t.preview ?? t.body}</p>
      <Button type="button" size="sm" onClick={() => void onPick(t)} data-testid="send-template">
        <Send /> Send template
      </Button>
    </div>
  );
}
