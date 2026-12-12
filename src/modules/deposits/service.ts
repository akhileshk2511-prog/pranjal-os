// Deposit ledger rules (double entry). Every event posts one debit and one credit of the same amount.
//
// Accounts, read as "where the tenant's deposit money sits":
//   tenant            the tenant's side; its credit balance is what they paid in
//   held_by_pranjal   held in Pranjal's client account
//   held_by_landlord  passed on to the landlord
//   deductions        kept for damages or dues, agreed at move-out
//   refunded          paid back to the tenant
//
// received                debit held_by_X        credit tenant
// transferred_to_landlord debit held_by_landlord credit held_by_pranjal
// deduction               debit deductions       credit held_by_X
// refund                  debit refunded         credit held_by_X

export type DepositAccount = 'tenant' | 'held_by_pranjal' | 'held_by_landlord' | 'deductions' | 'refunded';
export type DepositEvent = 'received' | 'transferred_to_landlord' | 'deduction' | 'refund' | 'adjustment';
export type Holder = 'held_by_pranjal' | 'held_by_landlord';

export const EVENT_LABEL: Record<DepositEvent, string> = {
  received: 'Deposit received',
  transferred_to_landlord: 'Passed to landlord',
  deduction: 'Deduction',
  refund: 'Refund to tenant',
  adjustment: 'Adjustment',
};

export const ACCOUNT_LABEL: Record<DepositAccount, string> = {
  tenant: 'Tenant',
  held_by_pranjal: 'Held by us',
  held_by_landlord: 'Held by landlord',
  deductions: 'Deductions',
  refunded: 'Refunded',
};

export interface Posting {
  account: DepositAccount;
  side: 'debit' | 'credit';
  amountPaise: number;
}

export function postings(event: Exclude<DepositEvent, 'adjustment'>, amountPaise: number, holder: Holder): Posting[] {
  const pair = (debit: DepositAccount, credit: DepositAccount): Posting[] => [
    { account: debit, side: 'debit', amountPaise },
    { account: credit, side: 'credit', amountPaise },
  ];
  switch (event) {
    case 'received':
      return pair(holder, 'tenant');
    case 'transferred_to_landlord':
      return pair('held_by_landlord', 'held_by_pranjal');
    case 'deduction':
      return pair('deductions', holder);
    case 'refund':
      return pair('refunded', holder);
  }
}

/** Debit minus credit per account. */
export function balances(entries: Pick<Posting, 'account' | 'side' | 'amountPaise'>[]): Record<DepositAccount, number> {
  const b: Record<DepositAccount, number> = { tenant: 0, held_by_pranjal: 0, held_by_landlord: 0, deductions: 0, refunded: 0 };
  for (const e of entries) b[e.account] += e.side === 'debit' ? e.amountPaise : -e.amountPaise;
  return b;
}

export function isBalanced(entries: Pick<Posting, 'side' | 'amountPaise'>[]): boolean {
  return entries.reduce((s, e) => s + (e.side === 'debit' ? e.amountPaise : -e.amountPaise), 0) === 0;
}

export interface DepositSummary {
  agreedPaise: number;
  receivedPaise: number;
  heldByUsPaise: number;
  heldByLandlordPaise: number;
  deductionsPaise: number;
  refundedPaise: number;
  /** Still to collect from the tenant. */
  pendingPaise: number;
  /** Still owed back to the tenant: held by us plus held by the landlord. */
  refundablePaise: number;
  settled: boolean;
}

export function summarise(entries: Pick<Posting, 'account' | 'side' | 'amountPaise'>[], agreedPaise: number): DepositSummary {
  const b = balances(entries);
  const received = -b.tenant;
  const refundable = b.held_by_pranjal + b.held_by_landlord;
  return {
    agreedPaise,
    receivedPaise: received,
    heldByUsPaise: b.held_by_pranjal,
    heldByLandlordPaise: b.held_by_landlord,
    deductionsPaise: b.deductions,
    refundedPaise: b.refunded,
    pendingPaise: Math.max(agreedPaise - received, 0),
    refundablePaise: refundable,
    settled: received > 0 && refundable === 0,
  };
}

/** Why an event cannot be posted, or null. Money cannot leave an account that does not hold it. */
export function validateEvent(
  s: DepositSummary,
  e: { event: Exclude<DepositEvent, 'adjustment'>; amountPaise: number; holder: Holder; reference?: string | null; proofMediaId?: string | null },
): string | null {
  if (!Number.isInteger(e.amountPaise) || e.amountPaise <= 0) return 'Enter an amount above zero';
  const held = e.holder === 'held_by_pranjal' ? s.heldByUsPaise : s.heldByLandlordPaise;
  switch (e.event) {
    case 'received':
      if (s.receivedPaise + e.amountPaise > s.agreedPaise) return 'That is more than the agreed deposit';
      return null;
    case 'transferred_to_landlord':
      if (e.amountPaise > s.heldByUsPaise) return 'We do not hold that much of this deposit';
      return null;
    case 'deduction':
      if (e.amountPaise > held) return e.holder === 'held_by_pranjal' ? 'We do not hold that much of this deposit' : 'The landlord does not hold that much of this deposit';
      return null;
    case 'refund':
      if (e.amountPaise > held) return e.holder === 'held_by_pranjal' ? 'We do not hold that much of this deposit' : 'The landlord does not hold that much of this deposit';
      if (!e.reference?.trim() && !e.proofMediaId) return 'Add the UTR or cheque number, or attach the refund proof';
      return null;
  }
}

/** Receipt number shown to tenants and landlords: DR- plus the last 8 characters of the entry group. */
export function receiptNo(entryGroupId: string): string {
  return `DR-${entryGroupId.replace(/-/g, '').slice(-8).toUpperCase()}`;
}
