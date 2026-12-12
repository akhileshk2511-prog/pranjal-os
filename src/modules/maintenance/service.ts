// Pure maintenance rules: status flow, owner approval threshold, response targets and visibility.

export type MaintenanceStatus = 'open' | 'acknowledged' | 'awaiting_owner_approval' | 'in_progress' | 'resolved' | 'closed' | 'rejected';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export type CostBorneBy = 'owner' | 'tenant' | 'agency';

export const STATUS_LABEL: Record<MaintenanceStatus, string> = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  awaiting_owner_approval: 'Waiting for owner',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
  rejected: 'Rejected',
};

export const PRIORITY_LABEL: Record<Priority, string> = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };

export const CATEGORIES = ['plumbing', 'electrical', 'appliance', 'carpentry', 'painting', 'pest', 'society', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  plumbing: 'Plumbing', electrical: 'Electrical', appliance: 'Appliance', carpentry: 'Carpentry', painting: 'Painting',
  pest: 'Pest control', society: 'Society or building', other: 'Other',
};

export const BORNE_LABEL: Record<CostBorneBy, string> = { owner: 'Owner', tenant: 'Tenant', agency: 'Pranjal Properties' };

const FLOW: Record<MaintenanceStatus, MaintenanceStatus[]> = {
  open: ['acknowledged', 'awaiting_owner_approval', 'in_progress', 'rejected'],
  acknowledged: ['awaiting_owner_approval', 'in_progress', 'rejected'],
  awaiting_owner_approval: ['in_progress', 'rejected'],
  in_progress: ['resolved', 'awaiting_owner_approval'],
  resolved: ['closed', 'in_progress'],
  closed: [],
  rejected: ['open'],
};

export function nextStatuses(s: MaintenanceStatus): MaintenanceStatus[] {
  return FLOW[s];
}

export function canMove(from: MaintenanceStatus, to: MaintenanceStatus): boolean {
  return FLOW[from].includes(to);
}

/** Repairs above this estimate need the owner's approval before work starts (₹5,000 by default). */
export const OWNER_APPROVAL_THRESHOLD_PAISE = 5_000_00;

export function needsOwnerApproval(estimatePaise: number | null, approvedAt: Date | string | null, threshold = OWNER_APPROVAL_THRESHOLD_PAISE): boolean {
  return !approvedAt && estimatePaise !== null && estimatePaise > threshold;
}

/** First-response targets by priority, in hours. */
export const RESPONSE_HOURS: Record<Priority, number> = { urgent: 4, high: 24, normal: 72, low: 168 };

export function responseDue(createdAt: Date | string, p: Priority): Date {
  return new Date(new Date(createdAt).getTime() + RESPONSE_HOURS[p] * 3_600_000);
}

const DONE = new Set<MaintenanceStatus>(['resolved', 'closed', 'rejected']);
export const isOpenStatus = (s: MaintenanceStatus) => !DONE.has(s);

/** Overdue when still open past the response target for its priority. */
export function isBreached(r: { status: MaintenanceStatus; priority: Priority; createdAt: Date | string }, now: Date): boolean {
  return isOpenStatus(r.status) && responseDue(r.createdAt, r.priority).getTime() < now.getTime();
}

/** What a portal user sees. Internal notes never leave the CRM; the flags hide a request from one side entirely. */
export function visibleTo(r: { visibleToTenant: boolean; visibleToLandlord: boolean }, who: 'tenant' | 'landlord'): boolean {
  return who === 'tenant' ? r.visibleToTenant : r.visibleToLandlord;
}

/** Errors for a status change, or null when fine. */
export function validateTransition(
  r: { status: MaintenanceStatus; estimatePaise: number | null; ownerApprovedAt: Date | string | null; actualCostPaise: number | null },
  to: MaintenanceStatus,
): string | null {
  if (!canMove(r.status, to)) return `Cannot move from ${STATUS_LABEL[r.status].toLowerCase()} to ${STATUS_LABEL[to].toLowerCase()}`;
  if (to === 'in_progress' && needsOwnerApproval(r.estimatePaise, r.ownerApprovedAt)) return 'The estimate is above ₹5,000. Get the owner’s approval first.';
  if (to === 'closed' && r.actualCostPaise === null) return 'Add the final bill (₹0 if there was no cost) before closing';
  return null;
}
