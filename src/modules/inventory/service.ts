// Pure inventory rules: unit status moves, hold lengths, countdowns and the tower grid layout.
// Unit tested in tests/unit/holds.test.ts and tests/unit/projects.test.ts.

export type UnitStatus = 'not_released' | 'available' | 'hold' | 'booked' | 'sold' | 'blocked';

export const UNIT_STATUSES: UnitStatus[] = ['available', 'hold', 'booked', 'sold', 'blocked', 'not_released'];

export const UNIT_STATUS_LABEL: Record<UnitStatus, string> = {
  available: 'Available',
  hold: 'On hold',
  booked: 'Booked',
  sold: 'Sold',
  blocked: 'Blocked',
  not_released: 'Not released',
};

/** Default hold, and the most an agent (own scope) or a manager (wider scope) may ask for. */
export const HOLD_DEFAULT_MIN = 30;
export const HOLD_MAX_AGENT_MIN = 24 * 60;
export const HOLD_MAX_MANAGER_MIN = 72 * 60;
/** Most live holds one person can keep at once, so good units are not parked. */
export const MAX_ACTIVE_HOLDS_PER_USER = 3;
export const HOLD_CHOICES_MIN = [30, 120, 24 * 60, 48 * 60, 72 * 60] as const;

export function holdLimitMin(scope: 'own' | 'team' | 'branch' | 'all' | null): number {
  return scope === 'own' ? HOLD_MAX_AGENT_MIN : HOLD_MAX_MANAGER_MIN;
}

export function holdLabel(min: number): string {
  if (min < 60) return `${min} min`;
  if (min < 24 * 60) return `${min / 60} h`;
  const d = min / (24 * 60);
  return `${d} day${d === 1 ? '' : 's'}`;
}

export interface HoldableUnit {
  status: UnitStatus;
  holdExpiresAt: Date | string | null;
}

/** A hold is dead once its expiry passes, even before the release job runs. */
export function isHoldExpired(u: HoldableUnit, now: Date = new Date()): boolean {
  return u.status === 'hold' && (!u.holdExpiresAt || +new Date(u.holdExpiresAt) <= +now);
}

/** Status the user should see (an expired hold reads as available). */
export function effectiveStatus(u: HoldableUnit, now: Date = new Date()): UnitStatus {
  return isHoldExpired(u, now) ? 'available' : u.status;
}

export function canHold(u: HoldableUnit, now: Date = new Date()): { ok: true } | { ok: false; error: string } {
  const s = effectiveStatus(u, now);
  if (s === 'available') return { ok: true };
  if (s === 'hold') return { ok: false, error: 'Someone else is holding this unit' };
  if (s === 'not_released') return { ok: false, error: 'This unit is not released for sale yet' };
  return { ok: false, error: `This unit is ${UNIT_STATUS_LABEL[s].toLowerCase()}` };
}

export function holdExpiry(now: Date, minutes: number): Date {
  return new Date(now.getTime() + minutes * 60_000);
}

/** Extending keeps the original start; the total can never pass the role limit from now. */
export function extendExpiry(current: Date, now: Date, addMin: number, limitMin: number): Date {
  const want = Math.max(current.getTime(), now.getTime()) + addMin * 60_000;
  return new Date(Math.min(want, now.getTime() + limitMin * 60_000));
}

/** Countdown text for a hold: "29:59", "1:05:09", or "2 d 3 h". */
export function formatCountdown(ms: number): string {
  if (ms <= 0) return '0:00';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86_400);
  if (d >= 1) return `${d} d ${Math.floor((s % 86_400) / 3600)} h`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Manual status changes from the grid (holds and bookings have their own flows). */
const MANUAL: Record<UnitStatus, UnitStatus[]> = {
  not_released: ['available', 'blocked'],
  available: ['blocked', 'not_released'],
  blocked: ['available', 'not_released'],
  hold: [],
  booked: [],
  sold: [],
};

export function manualMoves(from: UnitStatus): UnitStatus[] {
  return MANUAL[from];
}

export function canBook(u: HoldableUnit & { holdLeadId?: string | null }, leadId: string | null, now: Date = new Date()): { ok: true } | { ok: false; error: string } {
  const s = effectiveStatus(u, now);
  if (s === 'available') return { ok: true };
  if (s === 'hold') {
    if (u.holdLeadId && leadId && u.holdLeadId !== leadId) return { ok: false, error: 'This unit is held for another client' };
    return { ok: true };
  }
  return { ok: false, error: `This unit is ${UNIT_STATUS_LABEL[s].toLowerCase()}` };
}

// ---------- grid ----------

export interface GridUnit {
  id: string;
  floorNumber: number;
  unitNumber: string;
}

/** Rows top floor first; within a floor, units in natural number order (101, 102 ... 110). */
export function buildGrid<T extends GridUnit>(units: readonly T[]): { floor: number; units: T[] }[] {
  const byFloor = new Map<number, T[]>();
  for (const u of units) {
    const row = byFloor.get(u.floorNumber) ?? [];
    row.push(u);
    byFloor.set(u.floorNumber, row);
  }
  const collator = new Intl.Collator('en', { numeric: true });
  return [...byFloor.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([floor, row]) => ({ floor, units: row.sort((a, b) => collator.compare(a.unitNumber, b.unitNumber)) }));
}

export function statusCounts(units: readonly HoldableUnit[], now: Date = new Date()): Record<UnitStatus, number> {
  const out: Record<UnitStatus, number> = { available: 0, hold: 0, booked: 0, sold: 0, blocked: 0, not_released: 0 };
  for (const u of units) out[effectiveStatus(u, now)]++;
  return out;
}

/** Share of released units that are booked or sold, 0..100. */
export function absorption(counts: Record<UnitStatus, number>): number {
  const released = counts.available + counts.hold + counts.booked + counts.sold + counts.blocked;
  return released ? Math.round(((counts.booked + counts.sold) / released) * 100) : 0;
}
