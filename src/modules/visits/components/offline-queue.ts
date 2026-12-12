'use client';
// Offline queue for field actions (check-in). Buildings in Mumbai often have no signal in lifts and basements:
// the tap is saved locally with its original time and replayed when the phone is back online. Server actions are
// idempotent, so a replay after a slow success is harmless.
import { checkInVisit } from '../actions';

const KEY = 'pos.visits.queue.v1';

export interface QueuedCheckIn {
  kind: 'check_in';
  id: string;
  lat: number | null;
  lng: number | null;
  at: string;
}

function read(): QueuedCheckIn[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as QueuedCheckIn[];
  } catch {
    return [];
  }
}

function write(items: QueuedCheckIn[]): void {
  localStorage.setItem(KEY, JSON.stringify(items));
}

export function enqueueCheckIn(item: Omit<QueuedCheckIn, 'kind'>): void {
  write([...read().filter((q) => q.id !== item.id), { kind: 'check_in', ...item }]);
}

export function pendingFor(id: string): QueuedCheckIn | undefined {
  return read().find((q) => q.id === id);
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
        const res = await checkInVisit({ id: q.id, lat: q.lat, lng: q.lng, at: q.at });
        // Drop on success and on a business error (it will never succeed); keep on network failure.
        write(read().filter((x) => x.id !== q.id));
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
