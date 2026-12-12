// Cost sheet generator (F10.4). Pure: unit price + scheme charges + taxes, each line mapped to a bank account.
// GST on residential flats (rates in force since 1 April 2019, checked 12 Dec 2026):
//   under construction, not affordable: 5% of the agreement value, no input tax credit;
//   under construction, affordable (carpet up to 60 sq m in a metro and value up to ₹45 lakh): 1%;
//   ready to move with an occupancy certificate: no GST.
// Stamp duty and registration come from the shared Mumbai calculator (6%, women 5%, registration capped at ₹30,000).
// Every figure is an estimate the buyer confirms with the sub-registrar and their CA.
import { stampDuty, type BuyerProfile } from '@/lib/calculators/stamp-duty';
import { roundRupee, type OtherCharge, type UnitPrice } from '@/modules/pricing/engine';

export type GstMode = 'under_construction' | 'ready';
export type BankPurpose = 'collection' | 'rera_escrow' | 'gst' | 'stamp_duty' | 'brokerage' | 'other';

export const AFFORDABLE = { carpetSqmMax: 60, valuePaiseMax: 45_00_000_00 } as const;
const SQFT_PER_SQM = 10.7639;
export const DEFAULT_OTHER_GST_PERCENT = 18;

export interface CostLine {
  key: string;
  label: string;
  amountPaise: number;
  gstPaise: number;
  bankAccountId?: string;
  /** Who the money goes to, for the cost sheet's bank table. */
  purpose: BankPurpose;
  /** Paid to the government at registration, not to the developer. */
  government?: boolean;
}

export interface CostSheetInput {
  price: UnitPrice;
  carpetSqft: number;
  otherCharges: OtherCharge[];
  discountPaise?: number;
  gstMode: GstMode;
  buyer?: BuyerProfile;
  /** Account id per purpose. Lines fall back to collection, then nothing. */
  banks?: Partial<Record<BankPurpose, string>>;
}

export interface CostSheet {
  lines: CostLine[];
  discountPaise: number;
  agreementValuePaise: number;
  gstPercent: number;
  gstPaise: number;
  governmentPaise: number;
  totalPaise: number;
  /** Totals per bank account (GST goes to the GST account when one is mapped). */
  bankSplit: { bankAccountId: string | null; purpose: BankPurpose; amountPaise: number }[];
}

export function residentialGstPercent(mode: GstMode, carpetSqft: number, agreementValuePaise: number): number {
  if (mode === 'ready') return 0;
  const affordable = carpetSqft / SQFT_PER_SQM <= AFFORDABLE.carpetSqmMax && agreementValuePaise <= AFFORDABLE.valuePaiseMax;
  return affordable ? 1 : 5;
}

export function generateCostSheet(i: CostSheetInput): CostSheet {
  const banks = i.banks ?? {};
  const bank = (p: BankPurpose) => banks[p] ?? banks.collection;
  const discount = Math.max(0, Math.min(i.discountPaise ?? 0, i.price.agreementValuePaise));
  const av = i.price.agreementValuePaise - discount;
  const gstPct = residentialGstPercent(i.gstMode, i.carpetSqft, av);
  const avGst = roundRupee((av * gstPct) / 100);
  const escrow = bank('rera_escrow');

  const lines: CostLine[] = [
    { key: 'base', label: 'Base price (carpet area)', amountPaise: i.price.basePaise, gstPaise: 0, purpose: 'rera_escrow', ...(escrow ? { bankAccountId: escrow } : {}) },
  ];
  if (i.price.floorRisePaise > 0) lines.push({ key: 'floor_rise', label: 'Floor rise', amountPaise: i.price.floorRisePaise, gstPaise: 0, purpose: 'rera_escrow', ...(escrow ? { bankAccountId: escrow } : {}) });
  for (const p of i.price.plc) lines.push({ key: `plc_${p.key}`, label: p.label, amountPaise: p.amountPaise, gstPaise: 0, purpose: 'rera_escrow', ...(escrow ? { bankAccountId: escrow } : {}) });
  if (i.price.parkingPaise > 0) lines.push({ key: 'parking', label: 'Car parking', amountPaise: i.price.parkingPaise, gstPaise: 0, purpose: 'rera_escrow', ...(escrow ? { bankAccountId: escrow } : {}) });
  if (discount > 0) lines.push({ key: 'discount', label: 'Discount', amountPaise: -discount, gstPaise: 0, purpose: 'rera_escrow', ...(escrow ? { bankAccountId: escrow } : {}) });

  // GST on the agreement value sits on the first line so line totals add up to the sheet total.
  lines[0]!.gstPaise = avGst;

  for (const c of i.otherCharges) {
    const amount = roundRupee((c.fixedPaise ?? 0) + (c.percent ? (av * c.percent) / 100 : 0));
    if (amount <= 0) continue;
    const g = c.gstPercent ?? DEFAULT_OTHER_GST_PERCENT;
    const acct = c.bankAccountId ?? bank('collection');
    lines.push({ key: `other_${c.key}`, label: c.label, amountPaise: amount, gstPaise: roundRupee((amount * g) / 100), purpose: 'collection', ...(acct ? { bankAccountId: acct } : {}) });
  }

  const sd = stampDuty({ agreementValue: av / 100, buyer: i.buyer ?? 'man' });
  const sdAcct = bank('stamp_duty');
  lines.push({ key: 'stamp_duty', label: `Stamp duty and metro cess (${sd.stampDutyPct}%)`, amountPaise: sd.totalStampDuty * 100, gstPaise: 0, purpose: 'stamp_duty', government: true, ...(sdAcct ? { bankAccountId: sdAcct } : {}) });
  lines.push({ key: 'registration', label: 'Registration fee', amountPaise: sd.registrationFee * 100, gstPaise: 0, purpose: 'stamp_duty', government: true, ...(sdAcct ? { bankAccountId: sdAcct } : {}) });

  const gstPaise = lines.reduce((s, l) => s + l.gstPaise, 0);
  const governmentPaise = lines.filter((l) => l.government).reduce((s, l) => s + l.amountPaise, 0);
  const totalPaise = lines.reduce((s, l) => s + l.amountPaise + l.gstPaise, 0);

  const split = new Map<string, { bankAccountId: string | null; purpose: BankPurpose; amountPaise: number }>();
  const add = (id: string | undefined, purpose: BankPurpose, amt: number) => {
    if (amt === 0) return;
    const k = id ?? `none:${purpose}`;
    const cur = split.get(k) ?? { bankAccountId: id ?? null, purpose, amountPaise: 0 };
    cur.amountPaise += amt;
    split.set(k, cur);
  };
  const gstAcct = banks.gst;
  for (const l of lines) {
    add(l.bankAccountId, l.purpose, l.amountPaise);
    if (gstAcct) add(gstAcct, 'gst', l.gstPaise);
    else add(l.bankAccountId, l.purpose, l.gstPaise);
  }

  return { lines, discountPaise: discount, agreementValuePaise: av, gstPercent: gstPct, gstPaise, governmentPaise, totalPaise, bankSplit: [...split.values()] };
}
