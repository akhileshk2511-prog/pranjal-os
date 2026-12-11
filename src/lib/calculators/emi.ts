// Home loan EMI with a yearly amortisation summary. Amounts in rupees.

export interface EmiInput {
  principal: number;
  /** Annual interest rate in percent, e.g. 8.5 */
  annualRatePct: number;
  tenureMonths: number;
}

export interface EmiYear {
  year: number;
  principalPaid: number;
  interestPaid: number;
  closingBalance: number;
}

export interface EmiResult {
  emi: number;
  totalInterest: number;
  totalPayment: number;
  schedule: EmiYear[];
}

export function emiAmount(principal: number, annualRatePct: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const r = annualRatePct / 12 / 100;
  if (r === 0) return principal / months;
  const f = Math.pow(1 + r, months);
  return (principal * r * f) / (f - 1);
}

export function emi(input: EmiInput): EmiResult {
  const { principal, annualRatePct, tenureMonths } = input;
  const m = emiAmount(principal, annualRatePct, tenureMonths);
  const r = annualRatePct / 12 / 100;
  let balance = principal;
  const schedule: EmiYear[] = [];
  let yp = 0;
  let yi = 0;
  for (let i = 1; i <= tenureMonths; i++) {
    const interest = balance * r;
    const princ = Math.min(m - interest, balance);
    balance = Math.max(0, balance - princ);
    yp += princ;
    yi += interest;
    if (i % 12 === 0 || i === tenureMonths) {
      schedule.push({ year: Math.ceil(i / 12), principalPaid: Math.round(yp), interestPaid: Math.round(yi), closingBalance: Math.round(balance) });
      yp = 0;
      yi = 0;
    }
  }
  const total = m * tenureMonths;
  return { emi: Math.round(m), totalInterest: Math.round(total - principal), totalPayment: Math.round(total), schedule };
}

/** Largest loan a given EMI can service. */
export function loanForEmi(emiRupees: number, annualRatePct: number, months: number): number {
  if (emiRupees <= 0 || months <= 0) return 0;
  const r = annualRatePct / 12 / 100;
  if (r === 0) return emiRupees * months;
  const f = Math.pow(1 + r, months);
  return (emiRupees * (f - 1)) / (r * f);
}
