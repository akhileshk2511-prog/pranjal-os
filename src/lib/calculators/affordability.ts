// How much home can a household afford. Rupees.
// Assumptions (editable on the page): banks cap total EMIs at about 50% of net monthly income (FOIR);
// loan-to-value follows RBI tiers for housing loans: up to ₹30 lakh 90%, ₹30 to 75 lakh 80%, above ₹75 lakh 75%.
import { loanForEmi } from './emi';

export interface AffordabilityInput {
  monthlyIncome: number;
  existingEmis: number;
  downPayment: number;
  annualRatePct: number;
  tenureMonths: number;
  foirPct?: number;
}

export interface AffordabilityResult {
  maxEmi: number;
  maxLoanByIncome: number;
  maxLoan: number;
  maxPrice: number;
  ltvPct: number;
  limitedBy: 'income' | 'down_payment';
}

export function ltvForPrice(price: number): number {
  if (price <= 30_00_000) return 90;
  if (price <= 75_00_000) return 80;
  return 75;
}

export function affordability(i: AffordabilityInput): AffordabilityResult {
  const foir = i.foirPct ?? 50;
  const maxEmi = Math.max(0, (i.monthlyIncome * foir) / 100 - i.existingEmis);
  const byIncome = loanForEmi(maxEmi, i.annualRatePct, i.tenureMonths);
  let price = byIncome + i.downPayment;
  let ltv = ltvForPrice(price);
  let limitedBy: AffordabilityResult['limitedBy'] = 'income';
  // Down payment must cover (100 - LTV)% of the price.
  const priceByDown = (i.downPayment * 100) / (100 - ltv);
  if (priceByDown < price) {
    price = priceByDown;
    ltv = ltvForPrice(price);
    limitedBy = 'down_payment';
  }
  const loan = Math.max(0, Math.min(byIncome, price - i.downPayment));
  return {
    maxEmi: Math.round(maxEmi),
    maxLoanByIncome: Math.round(byIncome),
    maxLoan: Math.round(loan),
    maxPrice: Math.round(loan + i.downPayment),
    ltvPct: ltv,
    limitedBy,
  };
}
