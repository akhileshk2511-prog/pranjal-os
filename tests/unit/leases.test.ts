// M9 lease and deposit rules (pure): dates, rent schedule with escalation and pro-rating, renewal stages at
// 90/60/30 days, renewal draft, double-entry postings, balances and validation, statement text.
import { describe, expect, it } from 'vitest';
import { balances, isBalanced, postings, receiptNo, summarise, validateEvent } from '@/modules/deposits/service';
import { statementText } from '@/modules/deposits/statement';
import {
  addDays, addMonths, buildRentSchedule, daysBetween, effectiveStatus, escalationTable, lockInEndsOn, nextRenewalStatus, noticeBy,
  renewalDraft, renewalStageFor, rentForMonth, termMonths, totalRent,
} from '@/modules/leases/service';

describe('lease dates', () => {
  it('adds months with end-of-month clamping and counts days', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(30);
    expect(daysBetween('2026-12-31', '2026-12-01')).toBe(-30);
  });

  it('measures an 11 month leave and licence term', () => {
    expect(termMonths('2026-01-01', '2026-11-30')).toBe(11);
    expect(termMonths('2026-03-15', '2027-02-14')).toBe(11);
    expect(termMonths('2026-01-01', '2028-12-31')).toBe(36);
  });

  it('works out lock-in end and the notice deadline', () => {
    expect(lockInEndsOn('2026-01-01', 6)).toBe('2026-06-30');
    expect(lockInEndsOn('2026-01-01', null)).toBeNull();
    expect(noticeBy('2026-11-30', 30)).toBe('2026-10-31');
  });

  it('shows a running lease past its end date as expired', () => {
    expect(effectiveStatus('active', '2026-12-01', '2026-12-02')).toBe('expired');
    expect(effectiveStatus('active', '2026-12-02', '2026-12-02')).toBe('active');
    expect(effectiveStatus('draft', '2026-01-01', '2026-12-02')).toBe('draft');
  });
});

describe('rent and escalation', () => {
  it('compounds escalation every N months and rounds to the rupee', () => {
    expect(rentForMonth(6_500_000, 5, 12, 0)).toBe(6_500_000);
    expect(rentForMonth(6_500_000, 5, 12, 11)).toBe(6_500_000);
    expect(rentForMonth(6_500_000, 5, 12, 12)).toBe(6_825_000);
    expect(rentForMonth(6_500_000, 5, 12, 24)).toBe(7_166_300); // 65,000 x 1.05^2 = 71,662.50, rounded to 71,663
    expect(rentForMonth(6_500_000, null, null, 30)).toBe(6_500_000);
  });

  it('groups the escalation table into bands with totals', () => {
    const t = escalationTable(10_000_000, 10, 12, 36);
    expect(t).toEqual([
      { fromMonth: 1, toMonth: 12, rentPaise: 10_000_000, increasePaise: 0 },
      { fromMonth: 13, toMonth: 24, rentPaise: 11_000_000, increasePaise: 1_000_000 },
      { fromMonth: 25, toMonth: 36, rentPaise: 12_100_000, increasePaise: 1_100_000 },
    ]);
    expect(totalRent(10_000_000, 10, 12, 36)).toBe(12 * (10_000_000 + 11_000_000 + 12_100_000));
  });

  it('builds one rent row per licence month with due dates', () => {
    const s = buildRentSchedule({ startDate: '2026-01-01', endDate: '2026-11-30', rentPaiseMonthly: 5_000_000, rentDueDay: 5 });
    expect(s).toHaveLength(11);
    expect(s[0]).toEqual({ periodStart: '2026-01-01', periodEnd: '2026-01-31', dueDate: '2026-01-05', amountPaise: 5_000_000 });
    expect(s[10]!.periodEnd).toBe('2026-11-30');
  });

  it('pro-rates a short last period and falls back to the period start when the due day is already past', () => {
    const s = buildRentSchedule({ startDate: '2026-01-10', endDate: '2026-03-24', rentPaiseMonthly: 3_000_000, rentDueDay: 5 });
    expect(s).toHaveLength(3);
    expect(s[0]!.dueDate).toBe('2026-01-10');
    expect(s[2]).toMatchObject({ periodStart: '2026-03-10', periodEnd: '2026-03-24' });
    // 15 of 31 days of ₹30,000 = ₹14,516.13, rounded to the rupee
    expect(s[2]!.amountPaise).toBe(1_451_600);
  });

  it('applies escalation inside the schedule', () => {
    const s = buildRentSchedule({ startDate: '2026-01-01', endDate: '2027-12-31', rentPaiseMonthly: 10_000_000, escalationPercent: 5, escalationEveryMonths: 12, rentDueDay: 1 });
    expect(s).toHaveLength(24);
    expect(s[11]!.amountPaise).toBe(10_000_000);
    expect(s[12]!.amountPaise).toBe(10_500_000);
  });
});

describe('renewals', () => {
  it('stages a lease at 90, 60 and 30 days before it ends', () => {
    expect(renewalStageFor('2027-06-30', '2027-03-01')).toBe('not_due');
    expect(renewalStageFor('2027-06-30', '2027-04-01')).toBe('due_90');
    expect(renewalStageFor('2027-06-30', '2027-05-01')).toBe('due_60');
    expect(renewalStageFor('2027-06-30', '2027-06-01')).toBe('due_30');
  });

  it('only moves forward and leaves human states alone', () => {
    const l = { status: 'active' as const, endDate: '2027-06-30' };
    expect(nextRenewalStatus({ ...l, renewalStatus: 'not_due' }, '2027-04-05')).toBe('due_90');
    expect(nextRenewalStatus({ ...l, renewalStatus: 'due_90' }, '2027-04-05')).toBeNull();
    expect(nextRenewalStatus({ ...l, renewalStatus: 'not_due' }, '2027-06-10')).toBe('due_30');
    expect(nextRenewalStatus({ ...l, renewalStatus: 'due_60' }, '2027-04-05')).toBeNull();
    expect(nextRenewalStatus({ ...l, renewalStatus: 'in_negotiation' }, '2027-06-10')).toBeNull();
    expect(nextRenewalStatus({ ...l, renewalStatus: 'not_renewing' }, '2027-06-10')).toBeNull();
    expect(nextRenewalStatus({ ...l, status: 'draft', renewalStatus: 'not_due' }, '2027-06-10')).toBeNull();
  });

  it('drafts the next term from the day after the end at the stepped-up rent', () => {
    const d = renewalDraft({ startDate: '2026-01-01', endDate: '2026-11-30', rentPaiseMonthly: 6_000_000, depositPaise: 18_000_000 });
    expect(d).toEqual({ startDate: '2026-12-01', endDate: '2027-10-31', months: 11, rentPaiseMonthly: 6_300_000, depositPaise: 18_000_000, increasePercent: 5 });
    const e = renewalDraft({ startDate: '2026-01-01', endDate: '2028-12-31', rentPaiseMonthly: 10_000_000, depositPaise: 0, escalationPercent: 10, escalationEveryMonths: 12 }, { months: 12 });
    // last month rent 1,21,000 then +10%
    expect(e.rentPaiseMonthly).toBe(13_310_000);
    expect(e.endDate).toBe('2029-12-31');
  });
});

describe('deposit ledger', () => {
  it('posts balanced pairs for every event', () => {
    for (const ev of ['received', 'transferred_to_landlord', 'deduction', 'refund'] as const) {
      const p = postings(ev, 1_00_000_00, 'held_by_pranjal');
      expect(p).toHaveLength(2);
      expect(isBalanced(p)).toBe(true);
    }
    expect(postings('received', 100, 'held_by_landlord')).toEqual([
      { account: 'held_by_landlord', side: 'debit', amountPaise: 100 },
      { account: 'tenant', side: 'credit', amountPaise: 100 },
    ]);
  });

  it('tracks who holds the money through receive, transfer, deduction and refund', () => {
    const e = [
      ...postings('received', 300_000_00, 'held_by_pranjal'),
      ...postings('transferred_to_landlord', 300_000_00, 'held_by_pranjal'),
      ...postings('deduction', 20_000_00, 'held_by_landlord'),
      ...postings('refund', 280_000_00, 'held_by_landlord'),
    ];
    const b = balances(e);
    expect(b).toEqual({ tenant: -300_000_00, held_by_pranjal: 0, held_by_landlord: 0, deductions: 20_000_00, refunded: 280_000_00 });
    const s = summarise(e, 300_000_00);
    expect(s.receivedPaise).toBe(300_000_00);
    expect(s.refundablePaise).toBe(0);
    expect(s.settled).toBe(true);
  });

  it('refuses moves that the holder cannot cover, over-collection and refunds without proof', () => {
    const s = summarise(postings('received', 100_000_00, 'held_by_pranjal'), 150_000_00);
    expect(s.pendingPaise).toBe(50_000_00);
    expect(validateEvent(s, { event: 'received', amountPaise: 60_000_00, holder: 'held_by_pranjal' })).toMatch(/more than the agreed/);
    expect(validateEvent(s, { event: 'received', amountPaise: 50_000_00, holder: 'held_by_pranjal' })).toBeNull();
    expect(validateEvent(s, { event: 'transferred_to_landlord', amountPaise: 100_000_01, holder: 'held_by_pranjal' })).toMatch(/do not hold/);
    expect(validateEvent(s, { event: 'deduction', amountPaise: 1, holder: 'held_by_landlord' })).toMatch(/landlord does not hold/);
    expect(validateEvent(s, { event: 'refund', amountPaise: 100_000_00, holder: 'held_by_pranjal' })).toMatch(/UTR/);
    expect(validateEvent(s, { event: 'refund', amountPaise: 100_000_00, holder: 'held_by_pranjal', reference: 'UTR123' })).toBeNull();
    expect(validateEvent(s, { event: 'refund', amountPaise: 0, holder: 'held_by_pranjal', reference: 'x' })).toMatch(/above zero/);
  });

  it('numbers receipts from the entry group', () => {
    expect(receiptNo('0193b5a1-1111-7abc-8def-0123456789ab')).toBe('DR-456789AB');
  });

  it('writes a plain statement with Indian amounts and no dashes', () => {
    const lines = [
      { event: 'received' as const, receiptNo: 'DR-1', amountPaise: 3_00_000_00, occurredAt: '2026-01-01T06:30:00.000Z', reference: 'UTR 1', note: null },
      { event: 'refund' as const, receiptNo: 'DR-2', amountPaise: 3_00_000_00, occurredAt: '2026-12-05T06:30:00.000Z', reference: 'UTR 2', note: null, proofUrl: 'http://localhost:3000/api/media/x' },
    ];
    const s = summarise([...postings('received', 3_00_000_00, 'held_by_pranjal'), ...postings('refund', 3_00_000_00, 'held_by_pranjal')], 3_00_000_00);
    const text = statementText({ firstName: 'Karan', orgName: 'Pranjal Properties', leaseCode: 'LS-1001', place: 'Sample Tower', summary: s, lines });
    expect(text).toContain('₹3,00,000');
    expect(text).toContain('Refund to tenant');
    expect(text).toContain('Proof: http://localhost:3000/api/media/x');
    expect(text).toContain('fully settled');
    expect(text).not.toMatch(/[–—]/);
  });
});
