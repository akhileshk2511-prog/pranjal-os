// M10 lane D pure engines: unit pricing, cost sheet with GST and stamp duty and bank mapping, payment plan schedule,
// delay interest and payment allocation, GST split and invoice FY, commission rules and splits, booking flow rules.
import { describe, expect, it } from 'vitest';
import { approvalChain, canSign, confirmBlockers, kycGaps, maskDocNumber, validDocNumber } from '@/modules/bookings/flow';
import { billToOf, canMove, computeCommissions, gross, pickRules, type Rule } from '@/modules/commissions/engine';
import { generateCostSheet, residentialGstPercent } from '@/modules/cost-sheets/engine';
import { buildSchedule, validatePlan, type PlanStage } from '@/modules/payment-plans/schedule';
import { allocatePayment, daysLate, delayInterest, financialYear, gstSplit } from '@/modules/payments/money';
import { floorRiseRate, priceUnit } from '@/modules/pricing/engine';

const L = 1_00_000_00; // ₹1 lakh in paise

describe('unit pricing', () => {
  const scheme = {
    baseRatePaisePerSqft: 30_000_00,
    floorRiseRules: [{ fromFloor: 5, paisePerSqftPerFloor: 50_00 }],
    plcRules: [
      { key: 'sea_view', label: 'Sea view', paisePerSqft: 1_000_00 },
      { key: 'corner', label: 'Corner', fixedPaise: 2 * L },
    ],
    parkingPaise: 8 * L,
    otherCharges: [],
  };

  it('floor rise counts every floor from the start floor', () => {
    expect(floorRiseRate(scheme.floorRiseRules, 4)).toBe(0);
    expect(floorRiseRate(scheme.floorRiseRules, 5)).toBe(50_00);
    expect(floorRiseRate(scheme.floorRiseRules, 10)).toBe(6 * 50_00);
  });

  it('prices base, floor rise, PLC and parking on carpet area', () => {
    const p = priceUnit(scheme, { carpetSqft: 700, floorNumber: 10, plcKeys: ['sea_view', 'corner'] });
    expect(p.basePaise).toBe(700 * 30_000_00);
    expect(p.floorRisePaise).toBe(700 * 300_00);
    expect(p.plc.map((x) => x.amountPaise)).toEqual([700 * 1_000_00, 2 * L]);
    expect(p.agreementValuePaise).toBe(p.basePaise + p.floorRisePaise + 700 * 1_000_00 + 2 * L + 8 * L);
  });

  it('a floor-level override replaces the rules', () => {
    expect(priceUnit(scheme, { carpetSqft: 100, floorNumber: 20, plcKeys: [], floorRiseOverridePaisePerSqft: 10_00 }).floorRisePaise).toBe(100 * 10_00);
  });
});

describe('cost sheet', () => {
  const price = { basePaise: 200 * L, floorRisePaise: 5 * L, floorRisePaisePerSqft: 0, plc: [], parkingPaise: 10 * L, agreementValuePaise: 215 * L, effectiveRatePaisePerSqft: 0 };

  it('GST: 5% under construction, 1% affordable, none when ready', () => {
    expect(residentialGstPercent('under_construction', 800, 215 * L)).toBe(5);
    expect(residentialGstPercent('under_construction', 600, 44 * L)).toBe(1);
    expect(residentialGstPercent('under_construction', 700, 44 * L)).toBe(5); // 65 sq m is over 60
    expect(residentialGstPercent('ready', 800, 215 * L)).toBe(0);
  });

  it('applies the discount before GST and stamp duty, maps lines to bank accounts and adds up', () => {
    const s = generateCostSheet({
      price,
      carpetSqft: 800,
      otherCharges: [{ key: 'club', label: 'Club', fixedPaise: 2 * L }, { key: 'maint', label: 'Maintenance deposit', fixedPaise: 1 * L, gstPercent: 0 }],
      discountPaise: 5 * L,
      gstMode: 'under_construction',
      buyer: 'woman',
      banks: { rera_escrow: 'escrow', gst: 'gst', stamp_duty: 'sd', collection: 'coll' },
    });
    expect(s.agreementValuePaise).toBe(210 * L);
    expect(s.gstPercent).toBe(5);
    const by = Object.fromEntries(s.lines.map((l) => [l.key, l]));
    expect(by.base!.gstPaise).toBe(10.5 * L);
    expect(by.discount!.amountPaise).toBe(-5 * L);
    expect(by.other_club!.gstPaise).toBe(0.36 * L);
    expect(by.other_maint!.gstPaise).toBe(0);
    expect(by.stamp_duty!.amountPaise).toBe(210 * L * 0.05); // woman buyer: 4% + 1% cess
    expect(by.registration!.amountPaise).toBe(30_000_00); // capped
    expect(by.base!.bankAccountId).toBe('escrow');
    expect(by.other_club!.bankAccountId).toBe('coll');
    const sum = s.lines.reduce((a, l) => a + l.amountPaise + l.gstPaise, 0);
    expect(s.totalPaise).toBe(sum);
    expect(s.bankSplit.reduce((a, b) => a + b.amountPaise, 0)).toBe(s.totalPaise);
    expect(s.bankSplit.find((b) => b.bankAccountId === 'gst')!.amountPaise).toBe(s.gstPaise);
  });
});

describe('payment plan schedule', () => {
  const stages: PlanStage[] = [
    { id: 'a', sequence: 1, name: 'Booking', percent: 10, trigger: 'on_booking', daysOffset: null, milestoneId: null },
    { id: 'b', sequence: 2, name: '30 days', percent: 20, trigger: 'days_after_booking', daysOffset: 30, milestoneId: null },
    { id: 'c', sequence: 3, name: 'Plinth', percent: 33.333, trigger: 'construction_milestone', daysOffset: null, milestoneId: 'm1' },
    { id: 'd', sequence: 4, name: 'Slab', percent: 31.667, trigger: 'construction_milestone', daysOffset: null, milestoneId: 'm2' },
    { id: 'e', sequence: 5, name: 'Possession', percent: 5, trigger: 'on_possession', daysOffset: null, milestoneId: null },
  ];

  it('validates that stages add up to 100%', () => {
    expect(validatePlan(stages)).toBeNull();
    expect(validatePlan([{ percent: 50 }, { percent: 40 }])).toMatch(/90%/);
  });

  it('splits the value, last stage takes the rounding, due dates follow triggers', () => {
    const rows = buildSchedule(stages, 1_23_45_678_00, 5, {
      bookingDate: '2026-12-01',
      possessionDate: '2029-06-30',
      milestones: { m1: { plannedDate: '2026-11-01', achievedOn: '2026-11-20' }, m2: { plannedDate: '2027-04-01', achievedOn: null } },
    });
    expect(rows.reduce((s, r) => s + r.amountPaise, 0)).toBe(1_23_45_678_00);
    expect(rows.reduce((s, r) => s + r.gstPaise, 0)).toBe(Math.round((1_23_45_678_00 * 0.05) / 100) * 100);
    expect(rows.map((r) => r.dueDate)).toEqual(['2026-12-01', '2026-12-31', '2026-12-05', null, null]);
    expect(rows[3]!.forecastDate).toBe('2027-04-01');
    expect(rows[4]!.forecastDate).toBe('2029-06-30');
    expect(rows.every((r) => r.amountPaise % 100 === 0)).toBe(true);
  });
});

describe('payments', () => {
  it('delay interest is simple interest per day late', () => {
    expect(daysLate('2026-12-01', '2026-11-30')).toBe(0);
    expect(daysLate('2026-12-01', '2026-12-31')).toBe(30);
    expect(delayInterest(10 * L, '2026-12-01', '2026-12-31', 10.95)).toBe(Math.round((10 * L * 10.95 * 30) / 36500 / 100) * 100);
    expect(delayInterest(10 * L, '2026-12-01', '2026-12-01')).toBe(0);
  });

  it('a payment clears interest first, then base and GST in proportion', () => {
    const a = allocatePayment(52_000_00, { basePaise: 1 * L, gstPaise: 5_000_00, interestPaise: 2_000_00 });
    expect(a.interestPaise).toBe(2_000_00);
    expect(a.basePaise + a.gstPaise).toBe(50_000_00);
    expect(a.gstPaise).toBe(Math.round((50_000_00 * 5_000_00) / 1_05_000_00));
    expect(allocatePayment(2 * L, { basePaise: 1 * L, gstPaise: 0, interestPaise: 0 }).excessPaise).toBe(1 * L);
  });

  it('brokerage GST is CGST plus SGST in Maharashtra, IGST elsewhere; invoice series by FY', () => {
    expect(gstSplit(10 * L, '27-Maharashtra')).toEqual({ cgstPaise: 0.9 * L, sgstPaise: 0.9 * L, igstPaise: 0 });
    expect(gstSplit(10 * L, '29-Karnataka')).toEqual({ cgstPaise: 0, sgstPaise: 0, igstPaise: 1.8 * L });
    expect(financialYear('2026-12-12')).toBe('26-27');
    expect(financialYear('2027-03-31')).toBe('26-27');
    expect(financialYear('2027-04-01')).toBe('27-28');
  });
});

describe('commissions', () => {
  const base: Omit<Rule, 'id' | 'name' | 'beneficiary' | 'basis'> = { dealType: null, projectId: null, percent: null, months: null, fixedPaise: null, slabs: null, split: null, priority: 0, isActive: true };
  const rules: Rule[] = [
    { ...base, id: 'f-any', name: 'Firm any', beneficiary: 'firm', basis: 'percent_of_value', percent: 1 },
    { ...base, id: 'f-np', name: 'Firm new project', beneficiary: 'firm', basis: 'percent_of_value', percent: 2, dealType: 'new_project' },
    { ...base, id: 'f-proj', name: 'Firm project X', beneficiary: 'firm', basis: 'percent_of_value', percent: 2.5, dealType: 'new_project', projectId: 'X' },
    { ...base, id: 'f-rent', name: 'Firm rent', beneficiary: 'firm', basis: 'months_of_rent', months: 1, dealType: 'rental' },
    { ...base, id: 'agent', name: 'Agent', beneficiary: 'agent', basis: 'percent_of_value', percent: 0.2, split: [{ role: 'closing_agent', percent: 70 }, { role: 'listing_agent', percent: 30 }] },
    { ...base, id: 'cp', name: 'CP', beneficiary: 'channel_partner', basis: 'percent_of_value', percent: 1.5, dealType: 'new_project' },
    { ...base, id: 'slab', name: 'Slab', beneficiary: 'co_broker', basis: 'slab', slabs: [{ fromPaise: 0, toPaise: 100 * L, percent: 1 }, { fromPaise: 100 * L, percent: 0.75 }] },
  ];

  it('the most specific rule wins', () => {
    expect(pickRules(rules, { dealType: 'new_project', projectId: 'X', valuePaise: 0 }).find((r) => r.beneficiary === 'firm')!.id).toBe('f-proj');
    expect(pickRules(rules, { dealType: 'new_project', projectId: 'Y', valuePaise: 0 }).find((r) => r.beneficiary === 'firm')!.id).toBe('f-np');
    expect(pickRules(rules, { dealType: 'resale', valuePaise: 0 }).find((r) => r.beneficiary === 'firm')!.id).toBe('f-any');
  });

  it('computes by basis, splits agent share, applies TDS for partners only', () => {
    expect(gross(rules[3]!, { dealType: 'rental', valuePaise: 0, monthlyRentPaise: 85_000_00 })).toBe(85_000_00);
    expect(gross(rules[6]!, { dealType: 'resale', valuePaise: 150 * L })).toBe(1.125 * L);
    const rows = computeCommissions(rules, { dealType: 'new_project', projectId: 'Y', valuePaise: 200 * L, partnerId: 'P1', people: { closing_agent: 'u1', listing_agent: 'u2' } });
    const firm = rows.find((r) => r.beneficiary === 'firm')!;
    expect(firm.amountPaise).toBe(4 * L);
    expect(firm.tdsPaise).toBe(0);
    const ag = rows.filter((r) => r.beneficiary === 'agent');
    expect(ag.map((r) => [r.userId, r.amountPaise])).toEqual([['u1', 28_000_00], ['u2', 12_000_00]]);
    const cp = rows.find((r) => r.beneficiary === 'channel_partner')!;
    expect(cp.amountPaise).toBe(3 * L);
    expect(cp.tdsPaise).toBe(6_000_00); // 194H 2%
    expect(computeCommissions(rules, { dealType: 'new_project', valuePaise: 200 * L }).some((r) => r.beneficiary === 'channel_partner')).toBe(false);
  });

  it('status moves follow Due, Invoiced, Paid, Settled', () => {
    expect(canMove('due', 'invoiced')).toBe(true);
    expect(canMove('due', 'settled')).toBe(false);
    expect(canMove('paid', 'settled')).toBe(true);
    expect(canMove('settled', 'due')).toBe(false);
  });

  it('invoice bill-to rides on a zero first line', () => {
    expect(billToOf([{ label: 'Bill to: Demo Dev', amountPaise: 0 }, { label: 'Brokerage', amountPaise: 5 }])).toEqual({ billTo: 'Demo Dev', lines: [{ label: 'Brokerage', amountPaise: 5 }] });
    expect(billToOf([{ label: 'Brokerage', amountPaise: 5 }]).billTo).toBeNull();
  });
});

describe('booking flow', () => {
  it('approval chain grows with the discount', () => {
    expect(approvalChain(0, 100 * L)).toEqual(['sales_manager']);
    expect(approvalChain(2 * L, 98 * L)).toEqual(['sales_manager', 'director']); // 2%
    expect(approvalChain(5 * L, 95 * L)).toEqual(['director']); // 5%
    expect(canSign('sales_manager', 'director')).toBe(false);
    expect(canSign('director', 'sales_manager')).toBe(true);
  });

  it('KYC needs a PAN and an address document per applicant', () => {
    const gaps = kycGaps([
      { contactId: 'a', name: 'A', docs: ['pan', 'aadhaar'] },
      { contactId: 'b', name: 'B', docs: ['pan'] },
      { contactId: 'c', name: 'C', docs: [] },
    ]);
    expect(gaps.map((g) => [g.contactId, g.missing.length])).toEqual([['b', 1], ['c', 2]]);
  });

  it('document numbers are validated and masked', () => {
    expect(validDocNumber('pan', 'abcde1234f')).toBe(true);
    expect(validDocNumber('pan', 'ABCD1234F')).toBe(false);
    expect(validDocNumber('aadhaar', '2345 6789 0123')).toBe(true);
    expect(validDocNumber('aadhaar', '1234 5678 9012')).toBe(false);
    expect(maskDocNumber('aadhaar', '2345 6789 0123')).toBe('XXXX XXXX 0123');
    expect(maskDocNumber('pan', 'ABCDE1234F')).toBe('XXXXXX234F');
  });

  it('confirming needs approval, a signature and the booking amount cleared', () => {
    expect(confirmBlockers({ status: 'approved', esignStatus: 'signed', bookingAmountPaise: 5 * L, clearedPaise: 5 * L })).toEqual([]);
    expect(confirmBlockers({ status: 'pending_approval', esignStatus: 'sent', bookingAmountPaise: 5 * L, clearedPaise: 0 })).toHaveLength(3);
  });
});
