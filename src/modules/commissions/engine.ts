// Commission engine (F10.8). Pure: pick the rule, work out the gross, split it, apply TDS.
// TDS on commission or brokerage paid to partners: section 194H at 2% (from 1 October 2024), checked 12 Dec 2026.
// Agent incentives are salary, taxed through payroll, so agent rows carry no TDS here.

export type DealType = 'rental' | 'resale' | 'new_project' | 'commercial_lease' | 'commercial_sale';
export type Beneficiary = 'firm' | 'agent' | 'co_broker' | 'channel_partner';
export type Basis = 'percent_of_value' | 'months_of_rent' | 'fixed' | 'slab';
export type SplitRole = 'listing_agent' | 'closing_agent' | 'caller' | 'manager';
export type CommissionStatus = 'projected' | 'due' | 'invoiced' | 'paid' | 'settled' | 'cancelled';

export const TDS_194H_PERCENT = 2;

export interface Rule {
  id: string;
  name: string;
  dealType: DealType | null;
  projectId: string | null;
  beneficiary: Beneficiary;
  basis: Basis;
  percent: number | null;
  months: number | null;
  fixedPaise: number | null;
  slabs: { fromPaise: number; toPaise?: number; percent: number }[] | null;
  split: { role: SplitRole; percent: number }[] | null;
  priority: number;
  isActive: boolean;
}

export interface DealFacts {
  dealType: DealType;
  projectId?: string | null;
  valuePaise: number;
  monthlyRentPaise?: number | null;
  people?: Partial<Record<SplitRole, string>>;
  partnerId?: string | null;
}

export interface CommissionRow {
  ruleId: string;
  beneficiary: Beneficiary;
  userId: string | null;
  partnerId: string | null;
  role: SplitRole | null;
  basePaise: number;
  amountPaise: number;
  tdsPaise: number;
}

const rupee = (p: number) => Math.round(p / 100) * 100;

/** Most specific active rule per beneficiary: project match beats deal type match beats catch-all, then priority. */
export function pickRules(rules: Rule[], f: DealFacts): Rule[] {
  const fits = rules.filter(
    (r) => r.isActive && (r.dealType === null || r.dealType === f.dealType) && (r.projectId === null || r.projectId === f.projectId),
  );
  const score = (r: Rule) => (r.projectId ? 100 : 0) + (r.dealType ? 10 : 0);
  const best = new Map<Beneficiary, Rule>();
  for (const r of fits) {
    const cur = best.get(r.beneficiary);
    if (!cur || score(r) > score(cur) || (score(r) === score(cur) && r.priority > cur.priority)) best.set(r.beneficiary, r);
  }
  return [...best.values()];
}

export function gross(rule: Rule, f: DealFacts): number {
  switch (rule.basis) {
    case 'percent_of_value':
      return rupee((f.valuePaise * (rule.percent ?? 0)) / 100);
    case 'months_of_rent':
      return rupee((f.monthlyRentPaise ?? 0) * (rule.months ?? 0));
    case 'fixed':
      return rule.fixedPaise ?? 0;
    case 'slab': {
      const s = (rule.slabs ?? []).find((x) => f.valuePaise >= x.fromPaise && (x.toPaise === undefined || f.valuePaise < x.toPaise));
      return s ? rupee((f.valuePaise * s.percent) / 100) : 0;
    }
  }
}

export function tdsFor(beneficiary: Beneficiary, amountPaise: number): number {
  return beneficiary === 'co_broker' || beneficiary === 'channel_partner' ? rupee((amountPaise * TDS_194H_PERCENT) / 100) : 0;
}

/**
 * Commission rows for a deal or booking. Agent rules split their gross across roles; a role with nobody
 * assigned falls back to the firm. The firm row is what the firm invoices the client or developer for.
 */
export function computeCommissions(rules: Rule[], f: DealFacts): CommissionRow[] {
  const out: CommissionRow[] = [];
  for (const rule of pickRules(rules, f)) {
    const amount = gross(rule, f);
    if (amount <= 0) continue;
    if (rule.beneficiary === 'agent' && rule.split?.length) {
      let given = 0;
      rule.split.forEach((s, i) => {
        const who = f.people?.[s.role];
        const share = i === rule.split!.length - 1 ? amount - given : rupee((amount * s.percent) / 100);
        given += share;
        if (!who || share <= 0) return;
        out.push({ ruleId: rule.id, beneficiary: 'agent', userId: who, partnerId: null, role: s.role, basePaise: f.valuePaise, amountPaise: share, tdsPaise: 0 });
      });
      continue;
    }
    if ((rule.beneficiary === 'channel_partner' || rule.beneficiary === 'co_broker') && !f.partnerId) continue;
    out.push({
      ruleId: rule.id,
      beneficiary: rule.beneficiary,
      userId: null,
      partnerId: rule.beneficiary === 'firm' || rule.beneficiary === 'agent' ? null : (f.partnerId ?? null),
      role: null,
      basePaise: f.valuePaise,
      amountPaise: amount,
      tdsPaise: tdsFor(rule.beneficiary, amount),
    });
  }
  return out;
}

export const STATUS_LABEL: Record<CommissionStatus, string> = {
  projected: 'Projected',
  due: 'Due',
  invoiced: 'Invoiced',
  paid: 'Paid',
  settled: 'Settled',
  cancelled: 'Cancelled',
};

const NEXT: Record<CommissionStatus, CommissionStatus[]> = {
  projected: ['due', 'cancelled'],
  due: ['invoiced', 'paid', 'cancelled'], // paid: agent and partner payouts (firm rows go through an invoice)
  invoiced: ['paid', 'due', 'cancelled'],
  paid: ['settled'],
  settled: [],
  cancelled: [],
};
export function canMove(from: CommissionStatus, to: CommissionStatus): boolean {
  return NEXT[from].includes(to);
}

/** Invoice bill-to name stored as a zero-amount first line (see createInvoice). */
export const BILL_TO = 'Bill to: ';
export function billToOf(lines: { label: string; amountPaise: number }[]): { billTo: string | null; lines: { label: string; amountPaise: number }[] } {
  const first = lines[0];
  if (first && first.amountPaise === 0 && first.label.startsWith(BILL_TO)) return { billTo: first.label.slice(BILL_TO.length), lines: lines.slice(1) };
  return { billTo: null, lines };
}
