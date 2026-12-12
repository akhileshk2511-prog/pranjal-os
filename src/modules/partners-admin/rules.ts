// Pure rules for the staff partner screens (channel partners and co-brokers). Unit tested.

export type PartnerKind = 'channel_partner' | 'co_broker';
export type PartnerStatus = 'invited' | 'kyc_pending' | 'active' | 'suspended';

export const PARTNER_KIND_LABEL: Record<PartnerKind, string> = { channel_partner: 'Channel partner', co_broker: 'Co-broker' };
export const PARTNER_STATUS_LABEL: Record<PartnerStatus, string> = {
  invited: 'Invited',
  kyc_pending: 'KYC pending',
  active: 'Active',
  suspended: 'Suspended',
};

/** Which status changes a staff member may make from the partner screen. */
export function nextStatuses(current: PartnerStatus): PartnerStatus[] {
  switch (current) {
    case 'invited':
      return ['kyc_pending', 'active', 'suspended'];
    case 'kyc_pending':
      return ['active', 'suspended'];
    case 'active':
      return ['suspended'];
    case 'suspended':
      return ['active'];
  }
}

export function canMove(from: PartnerStatus, to: PartnerStatus): boolean {
  return nextStatuses(from).includes(to);
}

/** Maharashtra RERA agent numbers look like A51800012345 (letter A, then digits). Empty is allowed. */
export function validReraAgentNumber(v: string | null | undefined): boolean {
  if (!v) return true;
  return /^A\d{8,14}$/i.test(v.trim());
}

export interface CommissionLike {
  status: string;
  amountPaise: number;
}

/** Outstanding (due or invoiced) and paid (paid or settled) totals in paise. Projected and cancelled are left out. */
export function commissionTotals(rows: CommissionLike[]): { outstandingPaise: number; paidPaise: number; projectedPaise: number } {
  let outstandingPaise = 0;
  let paidPaise = 0;
  let projectedPaise = 0;
  for (const r of rows) {
    if (r.status === 'due' || r.status === 'invoiced') outstandingPaise += r.amountPaise;
    else if (r.status === 'paid' || r.status === 'settled') paidPaise += r.amountPaise;
    else if (r.status === 'projected') projectedPaise += r.amountPaise;
  }
  return { outstandingPaise, paidPaise, projectedPaise };
}
