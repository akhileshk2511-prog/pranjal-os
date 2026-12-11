// Maharashtra stamp duty and registration for a residential purchase inside Mumbai municipal limits (BMC).
// Rates checked on 11 Dec 2026 (see sources.ts):
//   stamp duty 5% + metro cess 1% = 6% of the higher of agreement value and ready reckoner value;
//   women buying alone (or only with other women) get a 1 percentage point concession on stamp duty: 5% total;
//   registration fee 1% of value, capped at ₹30,000 for properties above ₹30 lakh.
// These are estimates for planning. The final amount depends on the ready reckoner rate and the sub-registrar.

export type BuyerProfile = 'man' | 'woman' | 'women_jointly' | 'joint_with_man';

export const MUMBAI = {
  baseStampDutyPct: 5,
  metroCessPct: 1,
  womenConcessionPct: 1,
  registrationPct: 1,
  registrationCapRupees: 30_000,
} as const;

export interface StampDutyInput {
  /** Agreement value in rupees. */
  agreementValue: number;
  /** Ready reckoner (government) value in rupees, if known. Duty is charged on the higher value. */
  readyReckonerValue?: number;
  buyer: BuyerProfile;
}

export interface StampDutyResult {
  chargeableValue: number;
  stampDutyPct: number;
  stampDuty: number;
  metroCess: number;
  totalStampDuty: number;
  registrationFee: number;
  total: number;
  concessionApplied: boolean;
}

function roundRupee(n: number): number {
  return Math.round(n);
}

export function womenConcessionApplies(buyer: BuyerProfile): boolean {
  return buyer === 'woman' || buyer === 'women_jointly';
}

export function stampDuty(input: StampDutyInput): StampDutyResult {
  const value = Math.max(0, input.agreementValue, input.readyReckonerValue ?? 0);
  const concession = womenConcessionApplies(input.buyer);
  const basePct = MUMBAI.baseStampDutyPct - (concession ? MUMBAI.womenConcessionPct : 0);
  const stamp = roundRupee((value * basePct) / 100);
  const cess = roundRupee((value * MUMBAI.metroCessPct) / 100);
  const registration = Math.min(roundRupee((value * MUMBAI.registrationPct) / 100), MUMBAI.registrationCapRupees);
  return {
    chargeableValue: value,
    stampDutyPct: basePct + MUMBAI.metroCessPct,
    stampDuty: stamp,
    metroCess: cess,
    totalStampDuty: stamp + cess,
    registrationFee: registration,
    total: stamp + cess + registration,
    concessionApplied: concession,
  };
}
