'use client';
// One visit, mobile first: when and where, one big action for the current step (check in, then feedback),
// and the rest (confirm, move, no-show, cancel) underneath.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CalendarClock, CheckCircle2, MapPin, Navigation, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { cancelVisit, checkInVisit, rescheduleVisit, setVisitStatus } from '../actions';
import { VISIT_STATUS_LABEL, VISIT_STATUS_TONE, type VisitDTO } from '../types';
import { FeedbackForm } from './feedback-form';
import { currentPosition, enqueueCheckIn, flushQueue, pendingFor } from './offline-queue';

const fmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export function StatusPill({ status }: { status: VisitDTO['status'] }) {
  return <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium', VISIT_STATUS_TONE[status])}>{VISIT_STATUS_LABEL[status]}</span>;
}

function mapsLink(v: VisitDTO): string | null {
  const p = v.listings.find((l) => l.lat != null && l.lng != null);
  return p ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : null;
}

export function VisitCard({ visit: initial }: { visit: VisitDTO }) {
  const router = useRouter();
  const [v, setV] = React.useState(initial);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [queued, setQueued] = React.useState(false);
  const [moving, setMoving] = React.useState(false);

  React.useEffect(() => {
    const online = async () => {
      const n = await flushQueue();
      setQueued(!!pendingFor(v.id));
      if (n) {
        toast.success('Offline check-in synced');
        router.refresh();
      }
    };
    void online();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [v.id, router]);

  const open = ['scheduled', 'confirmed', 'requested'].includes(v.status);
  const nav = mapsLink(v);

  const checkIn = async () => {
    setBusy('checkin');
    const pos = await currentPosition();
    const at = new Date().toISOString();
    if (!navigator.onLine) {
      enqueueCheckIn({ id: v.id, lat: pos?.lat ?? null, lng: pos?.lng ?? null, at });
      setQueued(true);
      setBusy(null);
      setV({ ...v, status: 'checked_in', checkInAt: at });
      return void toast('Saved offline. It will sync when you are back online.');
    }
    try {
      const res = await checkInVisit({ id: v.id, lat: pos?.lat ?? null, lng: pos?.lng ?? null, at });
      if (!res.ok) return void toast.error(res.error);
      setV({ ...v, status: 'checked_in', checkInAt: res.data.at, checkInDistanceM: res.data.distanceM });
      if (res.data.far) toast.warning(`Checked in ${res.data.distanceM} m from the property`, { description: 'Your manager will see the distance.' });
      else toast.success(pos ? 'Checked in' : 'Checked in without location');
    } catch {
      enqueueCheckIn({ id: v.id, lat: pos?.lat ?? null, lng: pos?.lng ?? null, at });
      setQueued(true);
      setV({ ...v, status: 'checked_in', checkInAt: at });
      toast('No connection. Check-in saved and will sync.');
    } finally {
      setBusy(null);
    }
  };

  const status = async (s: 'confirmed' | 'no_show') => {
    setBusy(s);
    const res = await setVisitStatus({ id: v.id, status: s });
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    setV({ ...v, status: s });
    toast.success(s === 'confirmed' ? 'Marked confirmed' : 'Marked no-show. Call back task added for tomorrow.');
  };

  const cancel = async () => {
    setBusy('cancel');
    const res = await cancelVisit({ id: v.id });
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    setV({ ...v, status: 'cancelled' });
    toast.success('Visit cancelled');
  };

  const move = async (fd: FormData) => {
    const when = String(fd.get('when') ?? '');
    if (!when) return;
    setBusy('move');
    const res = await rescheduleVisit({ id: v.id, start: new Date(when).toISOString() });
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    setV({ ...v, status: 'scheduled', start: res.data.start });
    setMoving(false);
    toast.success(`Moved to ${res.data.label}`);
  };

  return (
    <article className="space-y-4" data-testid="visit-card">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs text-fg-muted">{v.code}{v.revisitNumber > 1 ? ` · visit ${v.revisitNumber}` : ''}</p>
          <h2 className="font-display text-h3 font-bold">{v.contact.name}</h2>
          <p className="flex items-center gap-1 text-sm text-fg-muted"><CalendarClock className="size-4" aria-hidden />{fmt.format(new Date(v.start))} with {v.agent.name}</p>
        </div>
        <div className="flex items-center gap-2">
          {queued && <span className="inline-flex items-center gap-1 text-xs text-warning-text"><WifiOff className="size-3" aria-hidden />Waiting to sync</span>}
          <StatusPill status={v.status} />
        </div>
      </header>

      <ol className="space-y-1.5">
        {v.listings.map((l, i) => (
          <li key={l.id} className="flex items-start gap-2 rounded-md border border-neutral-200 px-3 py-2 text-sm">
            <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-semibold text-white">{i + 1}</span>
            <span className="min-w-0">
              <span className="block truncate">{l.title ?? 'Property'}</span>
              <span className="block truncate text-xs text-fg-muted">{[l.code, l.subtitle].filter(Boolean).join(', ')}</span>
            </span>
          </li>
        ))}
        {v.listings.length === 0 && <li className="text-sm text-fg-muted">No properties attached.</li>}
      </ol>
      {(v.meetingPoint || v.keyPickupNote) && (
        <p className="flex items-start gap-1 text-sm"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{[v.meetingPoint, v.keyPickupNote && `Keys: ${v.keyPickupNote}`].filter(Boolean).join('. ')}</p>
      )}

      {open && (
        <div className="grid gap-2 sm:flex">
          <Button size="lg" className="w-full sm:w-auto" onClick={checkIn} disabled={!!busy} data-testid="check-in">
            <CheckCircle2 className="size-4" aria-hidden />
            {busy === 'checkin' ? 'Getting location' : 'Check in'}
          </Button>
          {nav && (
            <Button asChild size="lg" variant="secondary" className="w-full sm:w-auto">
              <a href={nav} target="_blank" rel="noopener noreferrer"><Navigation className="size-4" aria-hidden />Directions</a>
            </Button>
          )}
        </div>
      )}
      {v.status === 'checked_in' && v.checkInAt && (
        <p className="text-xs text-fg-muted">
          Checked in at {new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(v.checkInAt))}
          {v.checkInDistanceM != null ? `, ${v.checkInDistanceM} m from the property` : ''}
        </p>
      )}

      {(v.status === 'checked_in' || (open && v.started)) && !v.hasFeedback && (
        <section aria-labelledby="fb-h" className="rounded-lg bg-neutral-50 p-3">
          <h3 id="fb-h" className="mb-2 text-sm font-semibold">How did it go?</h3>
          <FeedbackForm visit={v} onDone={(r) => { setV({ ...v, status: 'completed', hasFeedback: true }); if (!r.queued) router.refresh(); }} />
        </section>
      )}

      {open && (
        <div className="flex flex-wrap gap-2 border-t border-neutral-100 pt-3 text-sm">
          {v.status !== 'confirmed' && <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => status('confirmed')}>Client confirmed</Button>}
          <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => setMoving((m) => !m)}>Move</Button>
          {v.started && <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => status('no_show')}>No-show</Button>}
          <Button variant="ghost" size="sm" disabled={!!busy} onClick={cancel} className="text-danger-text">Cancel visit</Button>
        </div>
      )}
      {moving && (
        <form action={move} className="flex gap-2">
          <input name="when" type="datetime-local" required aria-label="New date and time" className="h-9 flex-1 rounded-md border border-neutral-200 px-2 text-sm" />
          <Button type="submit" size="sm" disabled={busy === 'move'}>Save</Button>
        </form>
      )}
      {v.lead && (
        <p className="text-xs"><Link className="text-brand-700 hover:underline" href={`/app/leads/${v.lead.id}`}>Open lead {v.lead.code}</Link></p>
      )}
    </article>
  );
}
