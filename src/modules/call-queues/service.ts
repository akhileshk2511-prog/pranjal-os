// Pure call-queue rules: TRAI compliance gate, mock DND registry, calling hours, retry and progress. Unit tested.
import { is140Series, phoneDigits } from '@/modules/calls/service';
export { nextAttempt, type NextAttempt, type RetryRules, type DispositionLike, type DispositionCategory, type QueueItemStatus } from '@/modules/dialer/retry';

export type ListKind = 'enquired' | 'cold';
export type ScrubStatus = 'not_required' | 'pending' | 'done' | 'failed';
export type QueueStatus = 'draft' | 'active' | 'paused' | 'completed';

export interface QueueComplianceInput {
  listKind: ListKind;
  uses140Series: boolean;
  callerIdNumber: string | null;
  dndScrub: ScrubStatus;
}

export interface ComplianceCheck {
  ok: boolean;
  /** Human readable reasons the queue cannot go live. */
  problems: string[];
  /** The scrub must run before activation. */
  needsScrub: boolean;
}

/**
 * TRAI rules for a calling list:
 *  - "enquired" lists (people who asked us to call) may use a normal caller ID; DND scrub is not required.
 *  - "cold" (promotional) lists must use a 140-series caller ID and must be scrubbed against the DND registry.
 */
export function complianceCheck(q: QueueComplianceInput): ComplianceCheck {
  const problems: string[] = [];
  if (q.listKind === 'cold') {
    if (!q.uses140Series) problems.push('Cold lists are promotional calls and must use a 140-series caller ID.');
    else if (!is140Series(q.callerIdNumber)) problems.push('Set a valid 140-series caller ID (140XXXXXXX) for this cold list.');
    if (q.dndScrub === 'failed') problems.push('The DND scrub failed. Run it again before going live.');
  }
  const needsScrub = q.listKind === 'cold' && q.dndScrub !== 'done';
  return { ok: problems.length === 0, problems, needsScrub };
}

/** Initial scrub state for a new list. */
export function initialScrub(listKind: ListKind): ScrubStatus {
  return listKind === 'cold' ? 'pending' : 'not_required';
}

/**
 * Mock National DND registry (NCPR). Deterministic so demos and tests are stable: a number whose last two
 * digits are 13 or 31 is registered. Real lookups go through the telephony provider's scrub API in live mode.
 */
export function mockDndRegistered(phone: string): boolean {
  const d = phoneDigits(phone);
  const tail = d.slice(-2);
  return tail === '13' || tail === '31';
}

export interface CallingHours {
  from: string; // HH:MM IST
  to: string;
  days: number[]; // 0 Sunday .. 6 Saturday, IST
}

/** TRAI allows promotional calls 09:00 to 21:00. Checks the queue's own window in IST. */
export function withinCallingHours(h: CallingHours, now: Date): boolean {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const day = ist.getUTCDay();
  if (!h.days.includes(day)) return false;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const toMin = (s: string) => {
    const [hh, mm] = s.split(':').map(Number);
    return (hh ?? 0) * 60 + (mm ?? 0);
  };
  return mins >= toMin(h.from) && mins < toMin(h.to);
}

export interface ProgressCounts {
  total: number;
  pending: number;
  inProgress: number;
  done: number;
  skipped: number;
  dndBlocked: number;
  maxAttempts: number;
  connects: number;
}

/** Share of items that need no more dialling, 0 to 100. */
export function progressPercent(c: Pick<ProgressCounts, 'total' | 'done' | 'skipped' | 'dndBlocked' | 'maxAttempts'>): number {
  if (c.total <= 0) return 0;
  return Math.round(((c.done + c.skipped + c.dndBlocked + c.maxAttempts) / c.total) * 100);
}

/** Parse pasted or uploaded rows (name, phone) and drop duplicates by the last 10 digits. */
export function dedupeRows<T extends { phone: string }>(rows: T[]): { rows: T[]; duplicates: number; invalid: number } {
  const seen = new Set<string>();
  const out: T[] = [];
  let duplicates = 0;
  let invalid = 0;
  for (const r of rows) {
    const d = phoneDigits(r.phone);
    if (d.length !== 10) {
      invalid++;
      continue;
    }
    if (seen.has(d)) {
      duplicates++;
      continue;
    }
    seen.add(d);
    out.push(r);
  }
  return { rows: out, duplicates, invalid };
}
