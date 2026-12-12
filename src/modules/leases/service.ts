// Lease rules as pure functions: dates, rent schedule with escalation, renewal stages (90/60/30), renewal draft.
// Dates are ISO calendar dates (YYYY-MM-DD) in IST. Money is integer paise.

export type RenewalStage = 'not_due' | 'due_90' | 'due_60' | 'due_30';
export type RenewalStatus = RenewalStage | 'in_negotiation' | 'renewed' | 'not_renewing';
export type LeaseStatus = 'draft' | 'active' | 'notice_period' | 'expired' | 'renewed' | 'terminated';

export const RENEWAL_LABEL: Record<RenewalStatus, string> = {
  not_due: 'Not due',
  due_90: 'Due in 90 days',
  due_60: 'Due in 60 days',
  due_30: 'Due in 30 days',
  in_negotiation: 'In negotiation',
  renewed: 'Renewed',
  not_renewing: 'Not renewing',
};

export const STATUS_LABEL: Record<LeaseStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  notice_period: 'Notice period',
  expired: 'Expired',
  renewed: 'Renewed',
  terminated: 'Terminated',
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function parts(d: string): [number, number, number] {
  if (!ISO.test(d)) throw new Error(`Not an ISO date: ${d}`);
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return [y, m, day];
}

function iso(y: number, m0: number, d: number): string {
  const dt = new Date(Date.UTC(y, m0, d));
  return dt.toISOString().slice(0, 10);
}

/** Whole days from a to b (b minus a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function addDays(d: string, n: number): string {
  const [y, m, day] = parts(d);
  return iso(y, m - 1, day + n);
}

/** Calendar months, clamped to the month's last day (31 Jan + 1 month = 28 or 29 Feb). */
export function addMonths(d: string, n: number): string {
  const [y, m, day] = parts(d);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return iso(y, m - 1 + n, Math.min(day, last));
}

/** Term in whole months (an 11 month L&L from 1 Jan ends 30 Nov). */
export function termMonths(start: string, end: string): number {
  const [sy, sm, sd] = parts(start);
  const [ey, em, ed] = parts(addDays(end, 1));
  return (ey - sy) * 12 + (em - sm) - (ed < sd ? 1 : 0);
}

export function renewalStageFor(endDate: string, today: string): RenewalStage {
  const left = daysBetween(today, endDate);
  if (left <= 30) return 'due_30';
  if (left <= 60) return 'due_60';
  if (left <= 90) return 'due_90';
  return 'not_due';
}

const RANK: Record<RenewalStage, number> = { not_due: 0, due_90: 1, due_60: 2, due_30: 3 };

/**
 * The renewal status the daily job should move a lease to, or null when nothing changes.
 * Only moves forward, and never touches leases a person already took over (negotiating, renewed, not renewing).
 */
export function nextRenewalStatus(
  lease: { status: LeaseStatus; renewalStatus: RenewalStatus; endDate: string },
  today: string,
): RenewalStage | null {
  if (lease.status !== 'active' && lease.status !== 'notice_period') return null;
  if (!(lease.renewalStatus in RANK)) return null;
  const stage = renewalStageFor(lease.endDate, today);
  return RANK[stage] > RANK[lease.renewalStatus as RenewalStage] ? stage : null;
}

/** Round to the nearest whole rupee. */
export function roundRupee(paise: number): number {
  return Math.round(paise / 100) * 100;
}

/** Monthly rent in a given month of the term (0 based), compounding every `every` months. */
export function rentForMonth(base: number, pct: number | null | undefined, every: number | null | undefined, monthIndex: number): number {
  if (!pct || !every || every <= 0) return base;
  const steps = Math.floor(monthIndex / every);
  return roundRupee(base * Math.pow(1 + pct / 100, steps));
}

export interface EscalationRow {
  fromMonth: number; // 1 based
  toMonth: number;
  rentPaise: number;
  increasePaise: number;
}

/** Rent bands over a number of months, for the escalation calculator. */
export function escalationTable(base: number, pct: number | null | undefined, every: number | null | undefined, months: number): EscalationRow[] {
  const rows: EscalationRow[] = [];
  for (let m = 0; m < months; m++) {
    const rent = rentForMonth(base, pct, every, m);
    const last = rows[rows.length - 1];
    if (last && last.rentPaise === rent) last.toMonth = m + 1;
    else rows.push({ fromMonth: m + 1, toMonth: m + 1, rentPaise: rent, increasePaise: last ? rent - last.rentPaise : 0 });
  }
  return rows;
}

export function totalRent(base: number, pct: number | null | undefined, every: number | null | undefined, months: number): number {
  let t = 0;
  for (let m = 0; m < months; m++) t += rentForMonth(base, pct, every, m);
  return t;
}

export interface ScheduleTerms {
  startDate: string;
  endDate: string;
  rentPaiseMonthly: number;
  escalationPercent?: number | null;
  escalationEveryMonths?: number | null;
  rentDueDay: number;
}

export interface SchedulePeriod {
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  amountPaise: number;
}

/** One row per licence month. A short last month is pro-rated by days. Due on rentDueDay of the period's month. */
export function buildRentSchedule(t: ScheduleTerms): SchedulePeriod[] {
  const out: SchedulePeriod[] = [];
  if (daysBetween(t.startDate, t.endDate) < 0) return out;
  for (let i = 0; i < 240; i++) {
    const periodStart = addMonths(t.startDate, i);
    if (daysBetween(periodStart, t.endDate) < 0) break;
    const fullEnd = addDays(addMonths(t.startDate, i + 1), -1);
    const periodEnd = daysBetween(fullEnd, t.endDate) < 0 ? t.endDate : fullEnd;
    const rent = rentForMonth(t.rentPaiseMonthly, t.escalationPercent, t.escalationEveryMonths, i);
    const fullDays = daysBetween(periodStart, fullEnd) + 1;
    const days = daysBetween(periodStart, periodEnd) + 1;
    const amountPaise = days === fullDays ? rent : roundRupee((rent * days) / fullDays);
    const [y, m] = parts(periodStart);
    const dueDay = Math.min(Math.max(t.rentDueDay, 1), 28);
    const due = iso(y, m - 1, dueDay);
    out.push({ periodStart, periodEnd, dueDate: daysBetween(periodStart, due) < 0 ? periodStart : due, amountPaise });
  }
  return out;
}

export function lockInEndsOn(start: string, lockInMonths: number | null | undefined): string | null {
  return lockInMonths ? addDays(addMonths(start, lockInMonths), -1) : null;
}

/** Last day either side can serve notice to leave at the end of the term. */
export function noticeBy(endDate: string, noticeDays: number): string {
  return addDays(endDate, -noticeDays);
}

export interface RenewalDraftInput {
  startDate: string;
  endDate: string;
  rentPaiseMonthly: number;
  depositPaise: number;
  escalationPercent?: number | null;
  escalationEveryMonths?: number | null;
}

export interface RenewalDraft {
  startDate: string;
  endDate: string;
  months: number;
  rentPaiseMonthly: number;
  depositPaise: number;
  increasePercent: number;
}

/**
 * Terms for the next licence: starts the day after the current end, same length (default 11 months), rent stepped up
 * by `increasePercent` (default: the lease's own escalation, else 5%) on the rent in the last month of the current term.
 */
export function renewalDraft(cur: RenewalDraftInput, opts: { months?: number; increasePercent?: number } = {}): RenewalDraft {
  const curMonths = Math.max(termMonths(cur.startDate, cur.endDate), 1);
  const months = opts.months ?? (curMonths >= 1 && curMonths <= 60 ? curMonths : 11);
  const increasePercent = opts.increasePercent ?? cur.escalationPercent ?? 5;
  const lastRent = rentForMonth(cur.rentPaiseMonthly, cur.escalationPercent, cur.escalationEveryMonths, curMonths - 1);
  const startDate = addDays(cur.endDate, 1);
  return {
    startDate,
    endDate: addDays(addMonths(startDate, months), -1),
    months,
    rentPaiseMonthly: roundRupee(lastRent * (1 + increasePercent / 100)),
    depositPaise: cur.depositPaise,
    increasePercent,
  };
}

export function leaseCode(n: number): string {
  return `LS-${n}`;
}

/** Status a lease should show on a given day (draft and terminal states are left alone). */
export function effectiveStatus(s: LeaseStatus, endDate: string, today: string): LeaseStatus {
  if ((s === 'active' || s === 'notice_period') && daysBetween(today, endDate) < 0) return 'expired';
  return s;
}
