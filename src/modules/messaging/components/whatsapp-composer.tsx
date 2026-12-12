'use client';
// <WhatsAppComposer leadId open onOpenChange /> : WhatsApp the lead without leaving the record or the list.
// Opens (or creates) the lead's conversation, shows recent messages with live ticks, and sends text inside the
// 24 hour window or an approved template outside it. Used by W on the leads list and the lead record quick action.
import * as React from 'react';
import Link from 'next/link';
import { Inbox } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRealtime } from '@/lib/realtime/client';
import { loadInboxMeta, openLeadConversation } from '../actions';
import { INBOX_CONVERSATION_EVENT, INBOX_MESSAGE_EVENT, INBOX_STATUS_EVENT, type CannedReply, type ConversationItem, type InboxMessageEvent, type InboxStatusEvent, type MessageItem, type TemplateOption, type ThreadData } from '../types';
import { Composer } from './composer';
import { upsertMessage } from './inbox-store';
import { ThreadMessages } from './thread-messages';

type Thread = ThreadData & { templates: TemplateOption[]; orgId: string };

let cannedCache: CannedReply[] | null = null;

export function WhatsAppComposer({ leadId, open, onOpenChange, title }: { leadId: string; open: boolean; onOpenChange: (v: boolean) => void; title?: string }) {
  const [thread, setThread] = React.useState<Thread | null>(null);
  const [canned, setCanned] = React.useState<CannedReply[]>(cannedCache ?? []);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let live = true;
    void openLeadConversation({ leadId, channel: 'whatsapp' }).then((r) => {
      if (!live) return;
      if (!r.ok) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      setError(null);
      setThread(r.data);
    });
    if (!cannedCache) {
      void loadInboxMeta({}).then((r) => {
        if (r.ok) {
          cannedCache = r.data.canned;
          if (live) setCanned(r.data.canned);
        }
      });
    }
    return () => {
      live = false;
    };
  }, [open, leadId]);

  // Mounted per lead by its callers; a stale thread from another lead is never shown.
  const current = thread && thread.conversation.leadId === leadId ? thread : null;
  const convId = current?.conversation.id;
  useRealtime(open && convId && current ? `org:${current.orgId}:inbox` : null, (e) => {
    if (e.event === INBOX_MESSAGE_EVENT) {
      const d = e.data as InboxMessageEvent;
      if (d.conversation.id !== convId) return;
      setThread((t) => (t ? { ...t, conversation: d.conversation, messages: upsertMessage(t.messages, d.message) } : t));
    } else if (e.event === INBOX_STATUS_EVENT) {
      const d = e.data as InboxStatusEvent;
      if (d.conversationId !== convId) return;
      setThread((t) => (t ? { ...t, messages: t.messages.map((m) => (m.id === d.messageId ? { ...m, status: d.status, error: d.error ?? m.error } : m)) } : t));
    } else if (e.event === INBOX_CONVERSATION_EVENT) {
      const c = e.data as ConversationItem;
      if (c.id === convId) setThread((t) => (t ? { ...t, conversation: c } : t));
    }
  });

  const onSent = React.useCallback((m: MessageItem) => setThread((t) => (t ? { ...t, messages: upsertMessage(t.messages, m) } : t)), []);
  const recent = current ? { ...current, messages: current.messages.slice(-30), hasOlder: false } : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-lg" data-testid="whatsapp-composer">
        <DialogHeader className="border-b border-border px-4 py-3">
          <DialogTitle>WhatsApp {title ?? current?.conversation.contactName ?? ''}</DialogTitle>
          <DialogDescription className="flex items-center gap-2">
            <span>{current?.conversation.addressMasked ?? ' '}</span>
            {current ? (
              <Button asChild size="sm" variant="link" className="ml-auto h-auto p-0">
                <Link href={`/app/inbox?c=${current.conversation.id}`}>
                  <Inbox /> Open in inbox
                </Link>
              </Button>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        {error ? <p className="p-4 text-ui text-danger-text">{error}</p> : <ThreadMessages thread={recent} className="max-h-[45dvh] min-h-40" />}
        {current ? (
          <Composer
            conversation={current.conversation}
            templates={current.templates}
            canned={canned}
            compact
            blockedReason={current.doNotContact ? 'This contact asked not to be contacted. Internal notes only.' : null}
            onSent={onSent}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
