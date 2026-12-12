// Pure partner portal rules: client protection window, duplicate decisions, passbook totals and listing masking.

export type RegistrationOutcome = 'submitted' | 'accepted' | 'duplicate' | 'rejected' | 'expired' | 'converted';
export type CommissionStatus = 'projected' | 'due' | 'invoiced' | 'paid' | 'settled' | 'cancelled';
export type PayoutStatus = 'pending' | 'approved' | 'paid' | 'cancelled';

/** A registered client is protected for the partner for this many days (renewed by visits or a booking). */
export const PROTECTION_DAYS = 60;
/** A direct enquiry newer than this means the client is already ours, so a partner cannot register them. */
export const DIRECT_LEAD_LOOKBACK_DAYS = 90;

export const OUTCOME_LABEL: Record<RegistrationOutcome, string> = {
  submitted: 'Under review',
  accepted: 'Protected',
  duplicate: 'Already registered',
  rejected: 'Not accepted',
  expired: 'Protection ended',
  converted: 'Booked',
};

export const COMMISSION_LABEL: Record<CommissionStatus, string> = {
  projected: 'Expected',
  due: 'Due',
  invoiced: 'Invoiced',
  paid: 'Paid',
  settled: 'Settled',
  cancelled: 'Cancelled',
};

export function protectionUntil(from: Date, days = PROTECTION_DAYS): Date {
  return new Date(from.getTime() + days * 86_400_000);
}

export function daysLeft(until: Date | string | null, now: Date = new Date()): number | null {
  if (!until) return null;
  return Math.max(Math.ceil((new Date(until).getTime() - now.getTime()) / 86_400_000), 0);
}

/** Effective outcome: an accepted or submitted registration whose window has passed reads as expired. */
export function effectiveOutcome(outcome: RegistrationOutcome, until: Date | string | null, now: Date = new Date()): RegistrationOutcome {
  if ((outcome === 'accepted' || outcome === 'submitted') && until && new Date(until).getTime() <= now.getTime()) return 'expired';
  return outcome;
}

export interface LiveRegistration {
  partnerId: string;
  outcome: RegistrationOutcome;
  protectionUntil: Date | string | null;
}

export interface DirectLead {
  /** A partner who brought this lead, if any. */
  partnerId: string | null;
  status: string;
  lastActivityAt: Date | string | null;
  createdAt: Date | string;
}

export type RegistrationDecision =
  | { kind: 'accept' }
  | { kind: 'already_yours'; until: Date | string | null }
  | { kind: 'duplicate'; reason: 'other_partner' | 'direct_client' };

/**
 * Decide a partner's registration of a client.
 * - The same partner already protects them: nothing new is created.
 * - Another partner holds a live window: duplicate (first registration wins).
 * - The client reached us directly and is still active: duplicate (our client).
 * - Otherwise accept and start the window.
 */
export function decideRegistration(
  partnerId: string,
  existing: LiveRegistration[],
  leads: DirectLead[],
  now: Date = new Date(),
): RegistrationDecision {
  const live = existing.filter((r) => effectiveOutcome(r.outcome, r.protectionUntil, now) === 'accepted' || r.outcome === 'converted');
  const mine = live.find((r) => r.partnerId === partnerId);
  if (mine) return { kind: 'already_yours', until: mine.protectionUntil };
  if (live.length) return { kind: 'duplicate', reason: 'other_partner' };
  const cutoff = now.getTime() - DIRECT_LEAD_LOOKBACK_DAYS * 86_400_000;
  const direct = leads.some((l) => {
    if (l.partnerId === partnerId) return false;
    if (l.status === 'lost' || l.status === 'junk') return false;
    const last = new Date(l.lastActivityAt ?? l.createdAt).getTime();
    return last >= cutoff;
  });
  if (direct) return { kind: 'duplicate', reason: 'direct_client' };
  return { kind: 'accept' };
}

export interface PassbookCommission {
  amountPaise: number;
  tdsPaise: number;
  status: CommissionStatus;
}

export interface PassbookTotals {
  expectedPaise: number;
  duePaise: number;
  paidPaise: number;
  tdsPaise: number;
}

/** Totals for the partner passbook: expected (projected), due to be paid (due and invoiced), paid (paid and settled). TDS on paid lines. */
export function passbookTotals(rows: PassbookCommission[]): PassbookTotals {
  const t: PassbookTotals = { expectedPaise: 0, duePaise: 0, paidPaise: 0, tdsPaise: 0 };
  for (const r of rows) {
    if (r.status === 'projected') t.expectedPaise += r.amountPaise;
    else if (r.status === 'due' || r.status === 'invoiced') t.duePaise += r.amountPaise;
    else if (r.status === 'paid' || r.status === 'settled') {
      t.paidPaise += r.amountPaise - r.tdsPaise;
      t.tdsPaise += r.tdsPaise;
    }
  }
  return t;
}

/** Co-broke listings never show the unit number or owner to partners: "Tower B, 1204" becomes "Tower B". */
export function maskUnitTitle(title: string): string {
  return title
    .replace(/,?\s*(flat|unit|apt|apartment|shop|office)\s*(no\.?|number)?\s*[A-Z]?-?\d{2,5}[A-Z]?\b/gi, '')
    .replace(/,\s*\d{3,5}\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Last 10 digits of an Indian mobile, or null. */
export function mobileKey(input: string): string | null {
  const d = input.replace(/\D/g, '');
  const k = d.length > 10 ? d.slice(-10) : d;
  return /^[6-9]\d{9}$/.test(k) ? k : null;
}
