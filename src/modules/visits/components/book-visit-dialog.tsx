'use client';
// Book a site visit in two clicks: open (click 1), the next free slot and the best-matched listings are already
// picked, confirm (click 2). Everything else (other time, agent, listings, meeting point) is optional.
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRCompact, formatRent } from '@/lib/format';
import { cn } from '@/lib/utils';
import { insertTimelineItem } from '@/modules/timeline/cache';
import { bookVisit, fetchBookingContext, type BookResult } from '../actions';
import type { BookingContext } from '../types';

const inputCls =
  'h-9 w-full rounded-md border border-neutral-200 bg-white px-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';

export const bookingKey = (leadId: string, agentId?: string, listingId?: string) => ['visits', 'booking', leadId, agentId ?? 'owner', listingId ?? ''] as const;

/** Warm the dialog's data on hover or focus of the trigger so the dialog opens filled. */
export function usePrefetchBooking(leadId: string) {
  const qc = useQueryClient();
  return React.useCallback(() => {
    void qc.prefetchQuery({ queryKey: bookingKey(leadId), queryFn: () => fetchBookingContext(leadId), staleTime: 30_000 });
  }, [qc, leadId]);
}

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function BookVisitDialog(props: {
  leadId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onBooked?: (r: BookResult) => void;
  /** Booking from a listing: include and preselect it. */
  listingId?: string;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open ? <BookVisitBody {...props} /> : null}
    </Dialog>
  );
}

function BookVisitBody({
  leadId,
  onOpenChange,
  onBooked,
  listingId,
}: {
  leadId: string;
  onOpenChange: (o: boolean) => void;
  onBooked?: (r: BookResult) => void;
  listingId?: string;
}) {
  const qc = useQueryClient();
  const [agentId, setAgentId] = React.useState<string | undefined>(undefined);
  const q = useQuery({
    queryKey: bookingKey(leadId, agentId, listingId),
    queryFn: () => fetchBookingContext(leadId, agentId, listingId),
    staleTime: 30_000,
  });
  const ctx = q.data;
  const [slot, setSlot] = React.useState<string | null>(null); // ISO start, or 'custom'
  const [custom, setCustom] = React.useState('');
  const [picked, setPicked] = React.useState<Set<string> | null>(null);
  const [more, setMore] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);

  const chosenSlot = slot ?? ctx?.slots[0]?.start ?? null;
  const chosenListings = picked ?? new Set(ctx?.preselected ?? []);
  const start = chosenSlot === 'custom' ? (custom ? new Date(custom).toISOString() : null) : chosenSlot;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ctx || !start || busy) return;
    const fd = new FormData(formRef.current!);
    setBusy(true);
    const res = await bookVisit({
      leadId: ctx.lead.id,
      start,
      listingIds: ctx.listings.filter((l) => chosenListings.has(l.id)).map((l) => l.id),
      agentUserId: ctx.agent.id,
      meetingPoint: String(fd.get('meetingPoint') ?? '') || undefined,
      keyPickupNote: String(fd.get('keyPickupNote') ?? '') || undefined,
      note: String(fd.get('note') ?? '') || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      if (res.fieldErrors?.start) void qc.invalidateQueries({ queryKey: ['visits', 'booking', leadId] });
      return;
    }
    if (res.data.item) insertTimelineItem(qc, { type: 'lead', id: ctx.lead.id }, res.data.item);
    void qc.invalidateQueries({ queryKey: ['visits'] });
    toast.success(`Visit booked for ${res.data.label}`, {
      description: [res.data.code, res.data.stage ? `Lead moved to ${res.data.stage}` : null, ctx.lead.doNotContact ? 'No WhatsApp sent: contact opted out' : 'Confirmation queued on WhatsApp'].filter(Boolean).join('. '),
    });
    onBooked?.(res.data);
    onOpenChange(false);
  };

  return (
      <DialogContent className="sm:max-w-lg" data-testid="book-visit-dialog">
        <DialogHeader>
          <DialogTitle>Book a site visit</DialogTitle>
          <DialogDescription>{ctx ? `${ctx.lead.name} with ${ctx.agent.name}` : 'Finding free slots'}</DialogDescription>
        </DialogHeader>
        {!ctx ? (
          q.isFetched && !q.isFetching ? (
            <p className="text-sm text-fg-muted">This lead is not available to book.</p>
          ) : (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          )
        ) : (
          <form ref={formRef} onSubmit={submit} className="space-y-4">
            <fieldset>
              <legend className="mb-1.5 text-xs font-medium text-fg-muted">When</legend>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Free slots">
                {ctx.slots.map((s) => (
                  <button
                    key={s.start}
                    type="button"
                    role="radio"
                    aria-checked={chosenSlot === s.start}
                    onClick={() => setSlot(s.start)}
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-xs tabular-nums transition-colors',
                      chosenSlot === s.start ? 'border-brand-600 bg-brand-50 font-medium text-brand-700' : 'border-neutral-200 hover:border-neutral-300',
                    )}
                  >
                    {s.label}
                  </button>
                ))}
                <button
                  type="button"
                  role="radio"
                  aria-checked={chosenSlot === 'custom'}
                  onClick={() => {
                    setSlot('custom');
                    if (!custom) setCustom(toLocalInput(ctx.slots[0]?.start ?? new Date(Date.now() + 86_400_000).toISOString()));
                  }}
                  className={cn('rounded-full border px-3 py-1.5 text-xs', chosenSlot === 'custom' ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-neutral-200')}
                >
                  Other time
                </button>
              </div>
              {ctx.slots.length === 0 && chosenSlot !== 'custom' && <p className="mt-1 text-xs text-fg-muted">No free slot in the next week. Pick another time.</p>}
              {chosenSlot === 'custom' && (
                <input type="datetime-local" aria-label="Visit date and time" value={custom} onChange={(e) => setCustom(e.target.value)} className={cn(inputCls, 'mt-2')} required />
              )}
            </fieldset>

            <fieldset>
              <legend className="mb-1.5 text-xs font-medium text-fg-muted">Properties to show</legend>
              {ctx.listings.length === 0 ? (
                <p className="text-xs text-fg-muted">No matched listings yet. You can still book; add properties later.</p>
              ) : (
                <ul className="max-h-44 space-y-1 overflow-auto">
                  {ctx.listings.map((l) => {
                    const on = chosenListings.has(l.id);
                    return (
                      <li key={l.id}>
                        <label className={cn('flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-sm', on ? 'border-brand-300 bg-brand-50/50' : 'border-neutral-200')}>
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => {
                              const next = new Set(chosenListings);
                              if (on) next.delete(l.id);
                              else next.add(l.id);
                              setPicked(next);
                            }}
                            className="size-4 accent-brand-600"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{l.title}</span>
                            <span className="block truncate text-xs text-fg-muted">
                              {l.code}
                              {l.subtitle ? `, ${l.subtitle}` : ''}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs tabular-nums text-fg-muted">
                            {l.rentPaise != null ? formatRent(l.rentPaise) : l.pricePaise != null ? formatINRCompact(l.pricePaise) : ''}
                            {l.score != null ? ` · ${l.score}%` : ''}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>

            {more ? (
              <div className="space-y-2">
                <label className="block text-xs text-fg-muted">
                  Agent
                  <select className={inputCls} value={ctx.agent.id} onChange={(e) => { setAgentId(e.target.value); setSlot(null); }}>
                    {ctx.agents.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs text-fg-muted">
                  Meeting point
                  <input name="meetingPoint" className={inputCls} placeholder="Building gate, society office ..." maxLength={300} />
                </label>
                <label className="block text-xs text-fg-muted">
                  Key pickup
                  <input name="keyPickupNote" className={inputCls} placeholder="Keys with the watchman, owner present ..." maxLength={500} />
                </label>
                <textarea name="note" rows={2} placeholder="Notes" className={cn(inputCls, 'h-auto py-2')} aria-label="Notes" />
              </div>
            ) : (
              <button type="button" className="text-xs text-brand-700 underline-offset-2 hover:underline" onClick={() => setMore(true)}>
                Change agent, meeting point or keys
              </button>
            )}

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={busy || !start} data-testid="confirm-visit">
                {busy ? 'Booking' : 'Confirm visit'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
  );
}

export type { BookingContext };
