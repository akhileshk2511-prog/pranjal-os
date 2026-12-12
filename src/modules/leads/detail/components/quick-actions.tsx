'use client';
// Quick actions on the lead record: Call, WhatsApp, Log call, Note, Task, Book visit, Share listing.
// Calls go through the telephony adapter and WhatsApp through the inbox (both mock in development); numbers never reach the browser.
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarPlus, CheckSquare, MessageCircle, Phone, PhoneCall, Send, StickyNote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { insertTimelineItem } from '@/modules/timeline/cache';
import { composerId } from '@/modules/timeline/components/timeline';
import { createLeadTask, logLeadCall } from '../actions';
import { CallDock } from '@/modules/calls/components/call-button';
import { launchCall } from '@/modules/calls/components/call-store';
import type { LeadRecord } from '../types';
import { BookVisitDialog, usePrefetchBooking } from '@/modules/visits/components/book-visit-dialog';
import dynamic from 'next/dynamic';

const WhatsAppComposer = dynamic(() => import('@/modules/messaging/components/whatsapp-composer').then((m) => m.WhatsAppComposer), { ssr: false });
import type { useRevealedPhone } from './left-column';

export type QuickDialog = 'call' | 'task' | 'visit' | 'whatsapp' | null;

const OUTCOMES = [
  ['connected', 'Connected'], ['no_answer', 'No answer'], ['busy', 'Busy'], ['callback', 'Call back later'],
  ['not_interested', 'Not interested'], ['wrong_number', 'Wrong number'],
] as const;
const TASK_TYPES = [
  ['callback', 'Call back'], ['follow_up', 'Follow up'], ['meeting', 'Meeting'], ['document', 'Collect documents'],
  ['payment', 'Payment follow up'], ['custom', 'Other'],
] as const;

function defaultDue(hoursAhead: number): string {
  const d = new Date(Date.now() + hoursAhead * 3_600_000);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const inputCls = 'h-9 w-full rounded-md border border-neutral-200 bg-white px-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';

export function useQuickActions(lead: LeadRecord, phone: ReturnType<typeof useRevealedPhone>) {
  const [dialog, setDialog] = React.useState<QuickDialog>(null);
  const blocked = lead.contact.doNotContact;
  // Calls go through the telephony adapter (mock in development); the number never reaches the browser.
  const call = React.useCallback(async () => {
    if (blocked) return void toast.error('This contact asked not to be contacted');
    await launchCall({ leadId: lead.id });
  }, [blocked, lead.id]);
  // WhatsApp opens the in-app composer: the 24 hour window, templates and ticks live there.
  const whatsapp = React.useCallback(async () => {
    if (blocked) return void toast.error('This contact asked not to be contacted');
    void phone;
    setDialog('whatsapp');
  }, [blocked, phone]);
  const note = React.useCallback(() => {
    document.getElementById(composerId({ type: 'lead', id: lead.id }))?.focus();
  }, [lead.id]);
  return { dialog, setDialog, call, whatsapp, note };
}

export function QuickActions({ lead, qa }: { lead: LeadRecord; qa: ReturnType<typeof useQuickActions> }) {
  const prefetchBooking = usePrefetchBooking(lead.id);
  const items: { key: string; label: string; kbd: string; Icon: React.ComponentType<{ className?: string }>; onClick: () => void; onWarm?: () => void }[] = [
    { key: 'call', label: 'Call', kbd: 'C', Icon: Phone, onClick: () => void qa.call() },
    { key: 'wa', label: 'WhatsApp', kbd: 'W', Icon: MessageCircle, onClick: () => void qa.whatsapp() },
    { key: 'log', label: 'Log call', kbd: 'L', Icon: PhoneCall, onClick: () => qa.setDialog('call') },
    { key: 'note', label: 'Note', kbd: 'N', Icon: StickyNote, onClick: qa.note },
    { key: 'task', label: 'Task', kbd: 'T', Icon: CheckSquare, onClick: () => qa.setDialog('task') },
    { key: 'visit', label: 'Book visit', kbd: 'V', Icon: CalendarPlus, onClick: () => qa.setDialog('visit'), onWarm: prefetchBooking },
    { key: 'share', label: 'Share listing', kbd: '', Icon: Send, onClick: () => {
      const el = document.getElementById('lead-matches');
      if (!el) return void qa.whatsapp();
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast('Tick the matches to send, then press Share.');
    } },
  ];
  return (
    <>
      <div className="grid grid-cols-4 gap-1 px-4 py-3" data-testid="quick-actions">
        {items.map(({ key, label, kbd, Icon, onClick, onWarm }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            onPointerEnter={onWarm}
            onFocus={onWarm}
            data-testid={`qa-${key}`}
            title={kbd ? `${label} (${kbd})` : label}
            className="flex flex-col items-center gap-1 rounded-md px-1 py-2 text-xs text-neutral-700 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30"
          >
            <Icon className="size-4" aria-hidden />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>
      <CallDock />
      <LogCallDialog lead={lead} open={qa.dialog === 'call'} onOpenChange={(o) => qa.setDialog(o ? 'call' : null)} />
      <TaskDialog lead={lead} kind="task" open={qa.dialog === 'task'} onOpenChange={(o) => !o && qa.setDialog(null)} />
      <BookVisitDialog leadId={lead.id} open={qa.dialog === 'visit'} onOpenChange={(o) => !o && qa.setDialog(null)} />
      {qa.dialog === 'whatsapp' ? <WhatsAppComposer leadId={lead.id} title={lead.contact.fullName} open onOpenChange={(o) => !o && qa.setDialog(null)} /> : null}
    </>
  );
}

function LogCallDialog({ lead, open, onOpenChange }: { lead: LeadRecord; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const submit = async (fd: FormData) => {
    setBusy(true);
    const res = await logLeadCall({
      leadId: lead.id,
      direction: fd.get('direction') === 'inbound' ? 'inbound' : 'outbound',
      outcome: fd.get('outcome') as (typeof OUTCOMES)[number][0],
      durationSec: Math.round(Number(fd.get('minutes') || 0) * 60),
      note: String(fd.get('note') || '') || undefined,
    });
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    insertTimelineItem(qc, { type: 'lead', id: lead.id }, res.data);
    toast.success('Call logged');
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log a call</DialogTitle>
          <DialogDescription>With {lead.contact.fullName}</DialogDescription>
        </DialogHeader>
        <form action={submit} className="space-y-3" data-testid="log-call-form">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-fg-muted">Direction
              <select name="direction" className={inputCls} defaultValue="outbound">
                <option value="outbound">Outgoing</option>
                <option value="inbound">Incoming</option>
              </select>
            </label>
            <label className="text-xs text-fg-muted">Minutes
              <input name="minutes" type="number" min={0} step={0.5} defaultValue={2} className={inputCls} />
            </label>
          </div>
          <fieldset>
            <legend className="mb-1 text-xs text-fg-muted">Outcome</legend>
            <div className="flex flex-wrap gap-1">
              {OUTCOMES.map(([v, l], i) => (
                <label key={v} className="cursor-pointer">
                  <input type="radio" name="outcome" value={v} defaultChecked={i === 0} className="peer sr-only" />
                  <span className="inline-block rounded-full border border-neutral-200 px-2.5 py-1 text-xs peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:text-brand-700">{l}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <textarea name="note" rows={3} placeholder="What was discussed?" className={`${inputCls} h-auto py-2`} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>Save call</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TaskDialog({ lead, kind, open, onOpenChange }: { lead: LeadRecord; kind: 'task' | 'visit'; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const submit = async (fd: FormData) => {
    const due = String(fd.get('due') || '');
    if (!due) return void toast.error('Pick a date and time');
    setBusy(true);
    const res = await createLeadTask({
      leadId: lead.id,
      type: kind === 'visit' ? 'site_visit' : (fd.get('type') as (typeof TASK_TYPES)[number][0]),
      title: String(fd.get('title') || '') || undefined,
      dueAt: new Date(due).toISOString(),
      note: String(fd.get('note') || '') || undefined,
    });
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    insertTimelineItem(qc, { type: 'lead', id: lead.id }, res.data.item);
    toast.success(kind === 'visit' ? 'Visit booked as a task' : 'Task created');
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{kind === 'visit' ? 'Book a site visit' : 'New task'}</DialogTitle>
          <DialogDescription>
            {kind === 'visit' ? 'Creates a site visit task for the owner.' : `For ${lead.contact.fullName}`}
          </DialogDescription>
        </DialogHeader>
        <form action={submit} className="space-y-3" data-testid="task-form">
          {kind === 'task' && (
            <label className="block text-xs text-fg-muted">Type
              <select name="type" className={inputCls} defaultValue="follow_up">
                {TASK_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          )}
          <label className="block text-xs text-fg-muted">Title
            <input name="title" className={inputCls} placeholder={kind === 'visit' ? 'Site visit' : 'Follow up'} maxLength={200} />
          </label>
          <label className="block text-xs text-fg-muted">When
            <input name="due" type="datetime-local" required className={inputCls} defaultValue={defaultDue(kind === 'visit' ? 24 : 2)} />
          </label>
          <textarea name="note" rows={2} placeholder="Notes" className={`${inputCls} h-auto py-2`} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{kind === 'visit' ? 'Book visit' : 'Create task'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
