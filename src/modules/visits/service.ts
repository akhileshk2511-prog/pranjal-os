// Visit rules (pure): codes, reschedule tokens, reminder plan, check-in distance, day-route ordering, transitions.
import type { VisitStatus } from './types';

export type { VisitStatus } from './types';

/** VIS-2612-4821: month stamp plus 4 random digits; uniqueness is enforced by the (org, code) index. */
export function visitCode(now = new Date(), rand: () => number = Math.random): string {
  const yy = String(now.getUTCFullYear()).slice(2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `VIS-${yy}${mm}-${String(Math.floor(rand() * 10_000)).padStart(4, '0')}`;
}

export type ReminderKind = 'client_24h' | 'client_2h' | 'agent_2h' | 'missed';

export interface PlannedReminder {
  kind: ReminderKind;
  entityType: 'visit' | 'visit_missed';
  channel: 'whatsapp' | 'in_app';
  to: 'client' | 'agent';
  sendAt: Date;
}

/** Minutes after the start with no check-in before the missed-visit alert fires. */
export const MISSED_AFTER_MIN = 30;

/**
 * Reminders for a visit: client WhatsApp at 24 h and 2 h, agent in-app at 2 h, missed alert 30 min after start.
 * Reminders already in the past are skipped (a visit booked 3 hours out gets only the 2 h ones).
 */
export function reminderPlan(start: Date, now: Date, opts: { clientReachable: boolean }): PlannedReminder[] {
  const at = (minutesBefore: number) => new Date(start.getTime() - minutesBefore * 60_000);
  const plan: PlannedReminder[] = [];
  if (opts.clientReachable) {
    plan.push({ kind: 'client_24h', entityType: 'visit', channel: 'whatsapp', to: 'client', sendAt: at(24 * 60) });
    plan.push({ kind: 'client_2h', entityType: 'visit', channel: 'whatsapp', to: 'client', sendAt: at(120) });
  }
  plan.push({ kind: 'agent_2h', entityType: 'visit', channel: 'in_app', to: 'agent', sendAt: at(120) });
  plan.push({ kind: 'missed', entityType: 'visit_missed', channel: 'in_app', to: 'agent', sendAt: at(-MISSED_AFTER_MIN) });
  return plan.filter((r) => r.sendAt.getTime() > now.getTime());
}

const R = 6_371_000;
/** Great-circle distance in metres. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

/** Check-ins further than this from the property are flagged for the manager (GPS in Mumbai towers drifts). */
export const CHECK_IN_RADIUS_M = 300;

/** Mumbai average road speed for ETA estimates, km/h. Rough on purpose; a routing provider can replace it. */
const CITY_KMH = 18;
/** Roads are longer than straight lines; a common detour factor for dense cities. */
const DETOUR = 1.35;

export function travelMinutes(m: number): number {
  return Math.max(5, Math.round(((m * DETOUR) / 1000 / CITY_KMH) * 60));
}

export interface RouteStop {
  id: string;
  start: Date;
  lat: number | null;
  lng: number | null;
}

export interface OrderedStop {
  id: string;
  order: number;
  distanceM: number;
  etaMinutes: number;
}

/**
 * Day route. Visits are fixed in time, so the order is chronological; the route adds leg distances and travel
 * minutes, and flags legs where travel does not fit the gap. Stops without coordinates get a zero leg.
 */
export function orderRoute(stops: RouteStop[], startFrom?: { lat: number; lng: number } | null): { stops: OrderedStop[]; totalM: number; tight: string[] } {
  const sorted = [...stops].sort((a, b) => a.start.getTime() - b.start.getTime());
  let prev: { lat: number; lng: number } | null = startFrom ?? null;
  let prevEnd: Date | null = null;
  let total = 0;
  const tight: string[] = [];
  const out = sorted.map((s, i) => {
    const here = s.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng } : null;
    const d = prev && here ? distanceM(prev, here) : 0;
    const eta = d ? travelMinutes(d) : 0;
    if (prevEnd && eta && prevEnd.getTime() + eta * 60_000 > s.start.getTime()) tight.push(s.id);
    total += d;
    if (here) prev = here;
    prevEnd = new Date(s.start.getTime() + 60 * 60_000);
    return { id: s.id, order: i + 1, distanceM: d, etaMinutes: eta };
  });
  return { stops: out, totalM: total, tight };
}

const TRANSITIONS: Record<VisitStatus, VisitStatus[]> = {
  requested: ['scheduled', 'confirmed', 'cancelled'],
  scheduled: ['confirmed', 'checked_in', 'completed', 'no_show', 'cancelled', 'scheduled'],
  confirmed: ['checked_in', 'completed', 'no_show', 'cancelled', 'scheduled'],
  checked_in: ['completed', 'no_show'],
  completed: [],
  no_show: ['scheduled'],
  cancelled: [],
  rescheduled: [],
};

export function canMove(from: VisitStatus, to: VisitStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Visits the client can still change from the reschedule link. */
export function clientCanChange(status: VisitStatus, start: Date, now: Date): boolean {
  return (status === 'scheduled' || status === 'confirmed' || status === 'requested') && start.getTime() > now.getTime() + 60 * 60_000;
}
