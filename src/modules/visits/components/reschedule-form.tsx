'use client';
// Client side of /v/{token}: pick one of the offered free slots, or cancel with an optional reason.
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { clientCancel, clientReschedule } from '../public-actions';
import type { SlotDTO } from '../types';

export function RescheduleForm({ token, slots }: { token: string; slots: SlotDTO[] }) {
  const [mode, setMode] = React.useState<'idle' | 'move' | 'cancel'>('idle');
  const [pick, setPick] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);

  const move = async () => {
    if (!pick) return;
    setBusy(true);
    const r = await clientReschedule({ token, start: pick });
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: `Done. Your visit is now ${r.label}. We have told your agent.` } : { ok: false, text: r.error });
    if (r.ok) setMode('idle');
  };
  const cancel = async () => {
    setBusy(true);
    const r = await clientCancel({ token, reason: reason || undefined });
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: 'Your visit is cancelled. Message us any time to book again.' } : { ok: false, text: r.error });
    if (r.ok) setMode('idle');
  };

  if (msg?.ok) return <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900" data-testid="client-result">{msg.text}</p>;
  return (
    <div className="space-y-3">
      {msg && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-900">{msg.text}</p>}
      {mode === 'idle' && (
        <div className="grid gap-2">
          <Button size="lg" onClick={() => setMode('move')} disabled={!slots.length}>Pick another time</Button>
          <Button size="lg" variant="secondary" onClick={() => setMode('cancel')}>Cancel visit</Button>
        </div>
      )}
      {mode === 'move' && (
        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-medium">Free times</legend>
          <div role="radiogroup" aria-label="Free times" className="grid grid-cols-1 gap-2">
            {slots.map((s) => (
              <button key={s.start} type="button" role="radio" aria-checked={pick === s.start} onClick={() => setPick(s.start)} className={cn('h-11 rounded-md border px-3 text-left text-sm', pick === s.start ? 'border-brand-600 bg-brand-50 font-medium text-brand-800' : 'border-neutral-200')}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button size="lg" className="flex-1" onClick={move} disabled={!pick || busy} data-testid="client-confirm-move">{busy ? 'Saving' : 'Confirm new time'}</Button>
            <Button size="lg" variant="ghost" onClick={() => setMode('idle')}>Back</Button>
          </div>
        </fieldset>
      )}
      {mode === 'cancel' && (
        <div className="space-y-3">
          <label className="block text-sm">
            Reason (optional)
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="mt-1 h-11 w-full rounded-md border border-neutral-200 px-3 text-sm" />
          </label>
          <div className="flex gap-2">
            <Button size="lg" variant="danger" className="flex-1" onClick={cancel} disabled={busy}>{busy ? 'Cancelling' : 'Yes, cancel'}</Button>
            <Button size="lg" variant="ghost" onClick={() => setMode('idle')}>Back</Button>
          </div>
        </div>
      )}
    </div>
  );
}
