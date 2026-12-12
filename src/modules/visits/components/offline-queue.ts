'use client';
// Offline queue for field actions (check-in and feedback). Buildings in Mumbai often have no signal in lifts and basements:
// the tap is saved locally with its original time and replayed when the phone is back online. Server actions are
// idempotent, so a replay after a slow success is harmless.
import { checkInVisit, submitVisitFeedback } from '../actions';
import type { FeedbackInput } from '../schema';

const KEY = 'pos.visits.queue.v1';

/** localStorage key, read by the app shell to decide whether to load this module and flush. */
export const VISIT_QUEUE_KEY = KEY;

export interface QueuedCheckIn {
  kind: 'check_in';
  id: string;
  lat: number | null;
  lng: number | null;
  at: string;
}

export interface QueuedFeedback {
  kind: 'feedback';
  id: string;
  input: FeedbackInput;
  at: string;
}

type Queued = QueuedCheckIn | QueuedFeedback;

function read(): Queued[] {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Queued[]).map((q) => ({ ...q, kind: q.kind ?? 'check_in' }) as Queued);
  } catch {
    return [];
  }
}

function write(items: Queued[]): void {
  localStorage.setItem(KEY, JSON.stringify(items));
}

const same = (a: Queued, kind: Queued['kind'], id: string) => a.kind === kind && a.id === id;

export function enqueueCheckIn(item: Omit<QueuedCheckIn, 'kind'>): void {
  write([...read().filter((q) => !same(q, 'check_in', item.id)), { kind: 'check_in', ...item }]);
}

/** Saves visit feedback to send later. Check-ins for the same visit are replayed first (queue order). */
export function enqueueFeedback(input: FeedbackInput): void {
  write([...read().filter((q) => !same(q, 'feedback', input.id)), { kind: 'feedback', id: input.id, input, at: new Date().toISOString() }]);
}

export function pendingFor(id: string): QueuedCheckIn | undefined {
  return read().find((q): q is QueuedCheckIn => same(q, 'check_in', id));
}

export function feedbackPendingFor(id: string): QueuedFeedback | undefined {
  return read().find((q): q is QueuedFeedback => same(q, 'feedback', id));
}

export function pendingCount(): number {
  return typeof localStorage === 'undefined' ? 0 : read().length;
}

let flushing = false;
/** Replays queued actions. Returns how many went through. */
export async function flushQueue(): Promise<number> {
  if (flushing || typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  flushing = true;
  let done = 0;
  try {
    for (const q of read()) {
      try {
        const res =
          q.kind === 'feedback' ? await submitVisitFeedback(q.input) : await checkInVisit({ id: q.id, lat: q.lat, lng: q.lng, at: q.at });
        // Drop on success and on a business error (it will never succeed); keep on network failure.
        write(read().filter((x) => !same(x, q.kind, q.id)));
        if (res.ok) done++;
      } catch {
        break;
      }
    }
  } finally {
    flushing = false;
  }
  return done;
}

/** GPS fix with a short timeout; null when denied or unavailable. */
export function currentPosition(timeoutMs = 8000): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}
