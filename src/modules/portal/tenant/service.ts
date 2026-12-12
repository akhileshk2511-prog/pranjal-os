// Pure tenant portal rules: what rent is next, whether the tenant can answer a renewal, which repairs they see.

export type RentStatus = 'due' | 'paid' | 'partially_paid' | 'overdue' | 'waived' | string;

export interface RentRow {
  dueDate: string; // yyyy-mm-dd
  amountPaise: number;
  paidPaise: number;
  status: RentStatus;
}

export interface RentPosition {
  next: RentRow | null;
  overdue: RentRow[];
  overduePaise: number;
}

/** Rent still owed for a period (0 when paid or waived). */
export function outstanding(r: RentRow): number {
  if (r.status === 'paid' || r.status === 'waived') return 0;
  return Math.max(r.amountPaise - r.paidPaise, 0);
}

/** Next rent to pay on or after today, plus everything already past due and unpaid. */
export function rentPosition(rows: RentRow[], today: string): RentPosition {
  const sorted = [...rows].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const overdue = sorted.filter((r) => r.dueDate < today && outstanding(r) > 0);
  const next = sorted.find((r) => r.dueDate >= today && outstanding(r) > 0) ?? null;
  return { next, overdue, overduePaise: overdue.reduce((s, r) => s + outstanding(r), 0) };
}

export type RenewalAnswer = 'renew' | 'move_out';
const OPEN_RENEWAL = new Set(['due_90', 'due_60', 'due_30', 'in_negotiation']);

/** A tenant can answer while a running lease is in its renewal window. "Renew" once talks have started is a no-op. */
export function canAnswerRenewal(leaseStatus: string, renewalStatus: string, answer: RenewalAnswer): boolean {
  if (leaseStatus !== 'active' && leaseStatus !== 'notice_period') return false;
  if (!OPEN_RENEWAL.has(renewalStatus)) return false;
  if (answer === 'renew' && renewalStatus === 'in_negotiation') return false;
  return true;
}

export function renewalStatusFor(answer: RenewalAnswer): 'in_negotiation' | 'not_renewing' {
  return answer === 'renew' ? 'in_negotiation' : 'not_renewing';
}

/** Days from today to the end date (negative when past). */
export function daysTo(endDate: string, today: string): number {
  return Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export interface RepairVisibility {
  visibleToTenant: boolean;
  raisedByContactId: string | null;
}

/** Tenants see repairs flagged for them and anything they raised themselves. */
export function tenantSees(r: RepairVisibility, contactId: string): boolean {
  return r.visibleToTenant || r.raisedByContactId === contactId;
}

/** Tenant-friendly labels; internal steps such as waiting for the owner read as "With the owner". */
export const TENANT_REPAIR_LABEL: Record<string, string> = {
  open: 'Received',
  acknowledged: 'Seen by our team',
  awaiting_owner_approval: 'With the owner',
  in_progress: 'Being fixed',
  resolved: 'Fixed',
  closed: 'Closed',
  rejected: 'Not taken up',
};
