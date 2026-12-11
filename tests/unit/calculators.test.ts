import { describe, expect, it } from 'vitest';
import { affordability, computeBands, convertArea, emi, emiAmount, loanForEmi, ltvForPrice, rentVsBuy, stampDuty } from '@/lib/calculators';

describe('stamp duty (Mumbai)', () => {
  it('charges 6% for a man incl. 1% metro cess, registration capped at ₹30,000', () => {
    const r = stampDuty({ agreementValue: 2_00_00_000, buyer: 'man' });
    expect(r.stampDuty).toBe(10_00_000);
    expect(r.metroCess).toBe(2_00_000);
    expect(r.totalStampDuty).toBe(12_00_000);
    expect(r.stampDutyPct).toBe(6);
    expect(r.registrationFee).toBe(30_000);
    expect(r.total).toBe(12_30_000);
  });
  it('gives women buying alone a 1 point concession (5%)', () => {
    const r = stampDuty({ agreementValue: 1_00_00_000, buyer: 'woman' });
    expect(r.totalStampDuty).toBe(5_00_000);
    expect(r.concessionApplied).toBe(true);
  });
  it('applies the concession to women buying jointly with women only', () => {
    expect(stampDuty({ agreementValue: 1_00_00_000, buyer: 'women_jointly' }).stampDutyPct).toBe(5);
    expect(stampDuty({ agreementValue: 1_00_00_000, buyer: 'joint_with_man' }).stampDutyPct).toBe(6);
  });
  it('uses 1% registration below the cap', () => {
    expect(stampDuty({ agreementValue: 25_00_000, buyer: 'man' }).registrationFee).toBe(25_000);
    expect(stampDuty({ agreementValue: 30_00_000, buyer: 'man' }).registrationFee).toBe(30_000);
    expect(stampDuty({ agreementValue: 31_00_000, buyer: 'man' }).registrationFee).toBe(30_000);
  });
  it('charges on the higher of agreement and ready reckoner value', () => {
    const r = stampDuty({ agreementValue: 1_00_00_000, readyReckonerValue: 1_20_00_000, buyer: 'man' });
    expect(r.chargeableValue).toBe(1_20_00_000);
    expect(r.totalStampDuty).toBe(7_20_000);
  });
  it('handles zero', () => {
    expect(stampDuty({ agreementValue: 0, buyer: 'man' }).total).toBe(0);
  });
});

describe('emi', () => {
  it('matches the standard formula', () => {
    // ₹1 Cr, 8.5%, 20 years: about ₹86,782
    expect(Math.round(emiAmount(1_00_00_000, 8.5, 240))).toBe(86782);
  });
  it('builds a yearly schedule that pays the loan off', () => {
    const r = emi({ principal: 50_00_000, annualRatePct: 9, tenureMonths: 120 });
    expect(r.schedule).toHaveLength(10);
    expect(r.schedule.at(-1)!.closingBalance).toBe(0);
    const princ = r.schedule.reduce((s, y) => s + y.principalPaid, 0);
    expect(Math.abs(princ - 50_00_000)).toBeLessThan(20);
    expect(r.totalPayment - r.totalInterest).toBeCloseTo(50_00_000, -2);
  });
  it('handles 0% interest and zero principal', () => {
    expect(emiAmount(12_000, 0, 12)).toBe(1000);
    expect(emi({ principal: 0, annualRatePct: 8, tenureMonths: 12 }).emi).toBe(0);
  });
  it('inverts with loanForEmi', () => {
    const p = loanForEmi(emiAmount(80_00_000, 8.75, 300), 8.75, 300);
    expect(Math.round(p)).toBe(80_00_000);
  });
});

describe('affordability', () => {
  it('follows RBI LTV tiers', () => {
    expect(ltvForPrice(25_00_000)).toBe(90);
    expect(ltvForPrice(50_00_000)).toBe(80);
    expect(ltvForPrice(2_00_00_000)).toBe(75);
  });
  it('limits by income when the down payment is large', () => {
    const r = affordability({ monthlyIncome: 2_00_000, existingEmis: 0, downPayment: 1_00_00_000, annualRatePct: 8.5, tenureMonths: 240 });
    expect(r.limitedBy).toBe('income');
    expect(r.maxEmi).toBe(1_00_000);
    expect(r.maxPrice).toBe(r.maxLoan + 1_00_00_000);
  });
  it('limits by down payment when it is small', () => {
    const r = affordability({ monthlyIncome: 5_00_000, existingEmis: 20_000, downPayment: 20_00_000, annualRatePct: 8.5, tenureMonths: 240 });
    expect(r.limitedBy).toBe('down_payment');
    expect(r.maxPrice).toBeLessThanOrEqual(80_00_000 + 1);
  });
});

describe('area conversions', () => {
  it('converts carpet to built-up and super built-up with default loadings', () => {
    expect(convertArea(1000, 'carpet')).toMatchObject({ carpet: 1000, builtUp: 1200, superBuiltUp: 1350, carpetSqm: 92.9 });
  });
  it('converts back from super built-up', () => {
    expect(convertArea(1350, 'super_built_up').carpet).toBe(1000);
    expect(convertArea(1200, 'built_up', 20, 40).superBuiltUp).toBe(1400);
  });
});

describe('rent vs buy', () => {
  it('returns a verdict and consistent numbers', () => {
    const r = rentVsBuy({ price: 2_00_00_000, downPayment: 40_00_000, annualRatePct: 8.5, tenureMonths: 240, monthlyRent: 70_000, rentEscalationPct: 5, appreciationPct: 5, investmentReturnPct: 8, maintenancePerMonth: 8_000, years: 10 });
    expect(['buy', 'rent']).toContain(r.better);
    expect(r.loanBalanceAtEnd).toBeGreaterThan(0);
    expect(r.homeValueAtEnd).toBeGreaterThan(2_00_00_000);
    expect(r.totalRentPaid).toBeGreaterThan(70_000 * 120);
  });
});

describe('bands', () => {
  it('computes min, max, median and per sq ft by BHK, hiding thin rows', () => {
    const b = computeBands([
      { bhk: 2, amountPaise: 70_000_00, carpetSqft: 700 },
      { bhk: 2, amountPaise: 90_000_00, carpetSqft: 750 },
      { bhk: 2, amountPaise: 1_10_000_00, carpetSqft: 800 },
      { bhk: 3, amountPaise: 1_50_000_00, carpetSqft: 1100 },
      { bhk: null, amountPaise: 5 },
    ]);
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ bhk: 2, count: 3, minPaise: 70_000_00, maxPaise: 1_10_000_00, medianPaise: 90_000_00 });
    expect(b[0]!.medianPerSqftPaise).toBe(12000);
  });
  it('groups 5+ BHK together', () => {
    const b = computeBands([{ bhk: 5, amountPaise: 1 }, { bhk: 6, amountPaise: 3 }]);
    expect(b[0]).toMatchObject({ bhk: 5, count: 2, medianPaise: 2 });
  });
});
