// Pure buyer portal rules: what is still owed on a demand and how a demand reads to the buyer.

export interface DemandLike {
  amountPaise: number;
  gstPaise: number;
  interestPaise: number;
  paidPaise: number;
  status: string;
}

/** Balance on a demand: amount plus GST plus delay interest, less cleared payments. Paid or cancelled demands owe nothing. */
export function demandBalance(d: DemandLike): number {
  if (d.status === 'paid' || d.status === 'cancelled') return 0;
  return Math.max(d.amountPaise + d.gstPaise + d.interestPaise - d.paidPaise, 0);
}

export const DEMAND_LABEL: Record<string, string> = {
  raised: 'Due',
  sent: 'Due',
  partially_paid: 'Part paid',
  paid: 'Paid',
  overdue: 'Overdue',
};

export const VISIT_LABEL: Record<string, string> = {
  requested: 'Requested',
  scheduled: 'Booked',
  confirmed: 'Confirmed',
  checked_in: 'In progress',
  completed: 'Done',
  no_show: 'Missed',
  cancelled: 'Cancelled',
  rescheduled: 'Moved',
};

export const BOOKING_LABEL: Record<string, string> = {
  kyc_pending: 'Documents needed',
  pending_approval: 'Under approval',
  approved: 'Approved',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
};

export function isUpcomingVisit(status: string, startIso: string, now: Date = new Date()): boolean {
  return ['requested', 'scheduled', 'confirmed', 'checked_in'].includes(status) && new Date(startIso).getTime() >= now.getTime() - 3 * 3_600_000;
}
