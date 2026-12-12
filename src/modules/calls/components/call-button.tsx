'use client';
// <CallButton/>: one-click calling through the telephony adapter. The browser never receives the customer's
// number: the server dials (mock in development) and returns a masked number for display.
// <CallDock/>: the live call pill (status, timer, hang up) and the outcome form. Mount one per page.
import * as React from 'react';
import { toast } from 'sonner';
import { Loader2, Phone, PhoneOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRealtime } from '@/lib/realtime/client';
import { isTypingTarget } from '@/lib/shortcuts/is-typing';
import { cn } from '@/lib/utils';
import { getCallState, hangupCall, listDispositions, setDisposition } from '../actions';
import { CALL_UPDATED_EVENT, type CallUpdate, type DispositionOption } from '../events';
import { STATUS_LABEL, formatDuration } from '../service';
import { applyUpdate, launchCall, setLiveCall, useIsPrimaryDock, useLiveCall } from './call-store';

export interface CallButtonProps {
  leadId?: string;
  contactId?: string;
  queueItemId?: string;
  label?: string;
  size?: 'sm' | 'md';
  variant?: 'primary' | 'secondary' | 'ghost';
  className?: string;
  /** Render the live call dock with this button (default true). */
  dock?: boolean;
}

export function CallButton({ leadId, contactId, queueItemId, label = 'Call', size = 'sm', variant = 'primary', className, dock = true }: CallButtonProps) {
  const [busy, setBusy] = React.useState(false);
  const live = useLiveCall();
  const onThis = !!live && live.leadId === (leadId ?? null) && !live.endedAt;
  const start = async () => {
    setBusy(true);
    await launchCall({ leadId, contactId, queueItemId });
    setBusy(false);
  };
  return (
    <>
      <Button type="button" size={size} variant={variant} className={className} onClick={() => void start()} disabled={busy || onThis} data-testid="call-button">
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Phone aria-hidden />}
        {onThis ? 'On call' : label}
      </Button>
      {dock ? <CallDock /> : null}
    </>
  );
}

function useTicker(active: boolean): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export function CallDock() {
  const primary = useIsPrimaryDock();
  const live = useLiveCall();
  const ended = !!live?.endedAt;
  const now = useTicker(!!live && !ended);

  // Realtime from the worker, with a light poll as a fallback (SSE reconnects, background tabs).
  useRealtime(primary && live?.leadId ? `lead:${live.leadId}` : null, (e) => {
    if (e.event === CALL_UPDATED_EVENT) applyUpdate(e.data as CallUpdate);
  });
  const callId = live?.callId;
  const needsPoll = primary && !!live && (!ended || !live.hasRecording);
  React.useEffect(() => {
    if (!needsPoll || !callId) return;
    let stop = false;
    const tick = async () => {
      const s = await getCallState(callId).catch(() => null);
      if (!stop && s) applyUpdate(s);
    };
    const t = setInterval(() => void tick(), 2500);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [needsPoll, callId]);

  if (!primary || !live) return null;
  const elapsed = live.answeredAt ? Math.round(((live.endedAt ?? now) - live.answeredAt) / 1000) : null;
  const hangup = async () => {
    const r = await hangupCall({ callId: live.callId });
    if (!r.ok) toast.error(r.error);
  };
  return (
    <>
      <div
        role="status"
        aria-live="polite"
        data-testid="call-pill"
        data-status={live.status}
        className="fixed bottom-20 right-4 z-50 flex items-center gap-3 rounded-full border border-neutral-200 bg-white py-1.5 pl-4 pr-1.5 shadow-lg md:bottom-6 dark:bg-surface-raised"
      >
        <span className={cn('size-2 rounded-full', live.status === 'in_progress' ? 'bg-success animate-pulse' : ended ? 'bg-neutral-400' : 'bg-warning animate-pulse')} aria-hidden />
        <div className="min-w-0 text-sm leading-tight">
          <div className="truncate font-medium">{live.name}</div>
          <div className="text-xs text-fg-muted" data-testid="call-pill-number">
            {live.maskedNumber} . {STATUS_LABEL[live.status]}
            {elapsed !== null ? ` . ${formatDuration(elapsed)}` : ''}
          </div>
        </div>
        {!ended ? (
          <Button size="icon-sm" variant="danger" aria-label="Hang up" onClick={() => void hangup()} data-testid="call-hangup" className="rounded-full">
            <PhoneOff aria-hidden />
          </Button>
        ) : (
          <Button size="sm" variant="secondary" className="rounded-full" onClick={() => setLiveCall((s) => (s ? { ...s, outcomeOpen: true } : s))}>
            {live.outcomeSaved ? 'Done' : 'Add outcome'}
          </Button>
        )}
        {ended && live.outcomeSaved ? (
          <button type="button" className="px-2 text-xs text-fg-muted hover:text-fg" onClick={() => setLiveCall(null)} aria-label="Close">
            Close
          </button>
        ) : null}
      </div>
      <OutcomeDialog />
    </>
  );
}

function OutcomeDialog() {
  const live = useLiveCall();
  const [options, setOptions] = React.useState<DispositionOption[] | null>(null);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState('');
  const [followUp, setFollowUp] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const open = !!live?.outcomeOpen && !live.outcomeSaved;

  React.useEffect(() => {
    if (open && !options) void listDispositions().then(setOptions).catch(() => setOptions([]));
  }, [open, options]);

  // 1..9 picks a disposition while the form is open (outside text fields).
  React.useEffect(() => {
    if (!open || !options) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const d = options.find((o) => o.hotkey === e.key);
      if (d) {
        e.preventDefault();
        e.stopPropagation();
        setPicked(d.id);
      }
    };
    // Capture phase: the page's own single-key shortcuts must not swallow 1 to 9 while the form is open.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, options]);

  if (!live) return null;
  const sel = options?.find((o) => o.id === picked) ?? null;
  const save = async () => {
    if (!sel) return void toast.error('Pick an outcome');
    setSaving(true);
    const r = await setDisposition({
      callId: live.callId,
      dispositionId: sel.id,
      notes: notes.trim() || undefined,
      followUpAt: followUp ? new Date(followUp).toISOString() : undefined,
    });
    setSaving(false);
    if (!r.ok) return void toast.error(r.error);
    toast.success(r.data.taskId ? 'Outcome saved and follow-up added' : 'Outcome saved');
    setLiveCall((s) => (s ? { ...s, outcomeSaved: true, outcomeOpen: false } : s));
    setPicked(null);
    setNotes('');
    setFollowUp('');
  };
  return (
    <Dialog open={open} onOpenChange={(o) => setLiveCall((s) => (s ? { ...s, outcomeOpen: o } : s))}>
      <DialogContent
        className="sm:max-w-md"
        data-testid="call-outcome"
        onOpenAutoFocus={(e) => {
          // Keep focus off the notes box so 1 to 9 pick an outcome straight away.
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>How did the call go?</DialogTitle>
          <DialogDescription>
            {live.name}, {STATUS_LABEL[live.status].toLowerCase()}
            {live.talkSeconds ? `, ${formatDuration(live.talkSeconds)}` : ''}. Press 1 to 9 to pick.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Outcome">
          {(options ?? []).map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={picked === o.id}
              onClick={() => setPicked(o.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs',
                picked === o.id ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-neutral-200 hover:bg-neutral-50',
              )}
            >
              {o.hotkey ? <kbd className="font-mono text-[10px] text-fg-muted">{o.hotkey}</kbd> : null}
              {o.label}
            </button>
          ))}
          {options === null ? <span className="text-xs text-fg-muted">Loading outcomes</span> : null}
        </div>
        {sel && (sel.requiresFollowUp || sel.category === 'callback') ? (
          <label className="block text-xs text-fg-muted">
            {sel.category === 'callback' ? 'Call back at' : 'Follow up on'}
            <input type="datetime-local" value={followUp} onChange={(e) => setFollowUp(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-neutral-200 bg-white px-2 text-sm" />
          </label>
        ) : null}
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Notes (optional)" className="w-full rounded-md border border-neutral-200 bg-white px-2 py-2 text-sm" />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setLiveCall((s) => (s ? { ...s, outcomeOpen: false } : s))}>
            Later
          </Button>
          <Button onClick={() => void save()} disabled={saving || !sel} data-testid="call-outcome-save">
            {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Save outcome
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
