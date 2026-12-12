// M13 lane B pure rules: rent position, renewal answers, repair visibility, demand balance, partner protection window,
// duplicate decisions, passbook totals and co-broke masking.
import { describe, expect, it } from 'vitest';
import { demandBalance, isUpcomingVisit } from '@/modules/portal/buyer/service';
import { daysLeft, decideRegistration, effectiveOutcome, maskUnitTitle, mobileKey, passbookTotals, protectionUntil, PROTECTION_DAYS } from '@/modules/portal/partner/service';
import { canAnswerRenewal, daysTo, outstanding, rentPosition, renewalStatusFor, tenantSees } from '@/modules/portal/tenant/service';

const NOW = new Date('2026-12-12T10:00:00Z');

describe('tenant rent and renewal', () => {
  const rows = [
    { dueDate: '2026-10-05', amountPaise: 45_000_00, paidPaise: 45_000_00, status: 'paid' },
    { dueDate: '2026-11-05', amountPaise: 45_000_00, paidPaise: 20_000_00, status: 'overdue' },
    { dueDate: '2026-12-05', amountPaise: 45_000_00, paidPaise: 0, status: 'upcoming' },
    { dueDate: '2027-01-05', amountPaise: 47_250_00, paidPaise: 0, status: 'upcoming' },
  ];
  it('splits overdue rent from the next due rent', () => {
    const p = rentPosition(rows, '2026-12-12');
    expect(p.overdue.map((r) => r.dueDate)).toEqual(['2026-11-05', '2026-12-05']);
    expect(p.overduePaise).toBe(25_000_00 + 45_000_00);
    expect(p.next?.dueDate).toBe('2027-01-05');
  });
  it('treats paid and waived periods as settled', () => {
    expect(outstanding({ dueDate: '2026-01-01', amountPaise: 100, paidPaise: 0, status: 'waived' })).toBe(0);
    expect(rentPosition([rows[0]!], '2026-12-12')).toEqual({ next: null, overdue: [], overduePaise: 0 });
  });
  it('allows a renewal answer only in the window, and renew only once', () => {
    expect(canAnswerRenewal('active', 'due_60', 'renew')).toBe(true);
    expect(canAnswerRenewal('active', 'in_negotiation', 'renew')).toBe(false);
    expect(canAnswerRenewal('active', 'in_negotiation', 'move_out')).toBe(true);
    expect(canAnswerRenewal('active', 'not_due', 'renew')).toBe(false);
    expect(canAnswerRenewal('expired', 'due_30', 'move_out')).toBe(false);
    expect(renewalStatusFor('renew')).toBe('in_negotiation');
    expect(renewalStatusFor('move_out')).toBe('not_renewing');
  });
  it('counts days to the end date', () => {
    expect(daysTo('2027-01-11', '2026-12-12')).toBe(30);
    expect(daysTo('2026-12-01', '2026-12-12')).toBe(-11);
  });
  it('shows tenants only flagged repairs or their own', () => {
    expect(tenantSees({ visibleToTenant: false, raisedByContactId: 'me' }, 'me')).toBe(true);
    expect(tenantSees({ visibleToTenant: true, raisedByContactId: null }, 'me')).toBe(true);
    expect(tenantSees({ visibleToTenant: false, raisedByContactId: 'owner' }, 'me')).toBe(false);
  });
});

describe('buyer demands and visits', () => {
  it('owes amount plus GST plus interest less cleared payments', () => {
    expect(demandBalance({ amountPaise: 10_00_000_00, gstPaise: 50_000_00, interestPaise: 1_200_00, paidPaise: 5_00_000_00, status: 'partially_paid' })).toBe(5_51_200_00);
    expect(demandBalance({ amountPaise: 100, gstPaise: 5, interestPaise: 0, paidPaise: 0, status: 'paid' })).toBe(0);
    expect(demandBalance({ amountPaise: 100, gstPaise: 5, interestPaise: 0, paidPaise: 500, status: 'sent' })).toBe(0);
  });
  it('keeps a visit that started an hour ago in the upcoming list', () => {
    expect(isUpcomingVisit('confirmed', '2026-12-12T09:00:00Z', NOW)).toBe(true);
    expect(isUpcomingVisit('completed', '2026-12-13T09:00:00Z', NOW)).toBe(false);
    expect(isUpcomingVisit('scheduled', '2026-12-11T09:00:00Z', NOW)).toBe(false);
  });
});

describe('partner protection window and duplicates', () => {
  const live = (partnerId: string, days: number) => ({ partnerId, outcome: 'accepted' as const, protectionUntil: new Date(NOW.getTime() + days * 86_400_000) });
  it('protects for the configured days', () => {
    expect(PROTECTION_DAYS).toBe(60);
    expect(daysLeft(protectionUntil(NOW), NOW)).toBe(60);
    expect(effectiveOutcome('accepted', new Date(NOW.getTime() - 1000), NOW)).toBe('expired');
    expect(effectiveOutcome('duplicate', null, NOW)).toBe('duplicate');
  });
  it('accepts a new client', () => {
    expect(decideRegistration('p1', [], [], NOW)).toEqual({ kind: 'accept' });
  });
  it('first partner wins while the window is live', () => {
    expect(decideRegistration('p2', [live('p1', 10)], [], NOW)).toEqual({ kind: 'duplicate', reason: 'other_partner' });
    expect(decideRegistration('p1', [live('p1', 10)], [], NOW).kind).toBe('already_yours');
  });
  it('an expired window frees the client for another partner', () => {
    expect(decideRegistration('p2', [live('p1', -1)], [], NOW)).toEqual({ kind: 'accept' });
  });
  it('a booked client stays with the partner who brought them', () => {
    expect(decideRegistration('p2', [{ partnerId: 'p1', outcome: 'converted', protectionUntil: null }], [], NOW).kind).toBe('duplicate');
  });
  it('a client who reached us directly in the last 90 days is ours', () => {
    const recent = { partnerId: null, status: 'open', lastActivityAt: new Date(NOW.getTime() - 20 * 86_400_000), createdAt: '2026-01-01' };
    expect(decideRegistration('p1', [], [recent], NOW)).toEqual({ kind: 'duplicate', reason: 'direct_client' });
    const old = { ...recent, lastActivityAt: new Date(NOW.getTime() - 120 * 86_400_000) };
    expect(decideRegistration('p1', [], [old], NOW)).toEqual({ kind: 'accept' });
    const lost = { ...recent, status: 'lost' };
    expect(decideRegistration('p1', [], [lost], NOW)).toEqual({ kind: 'accept' });
  });
  it('validates Indian mobiles', () => {
    expect(mobileKey('+91 98200 12345')).toBe('9820012345');
    expect(mobileKey('12345')).toBeNull();
    expect(mobileKey('5820012345')).toBeNull();
  });
});

describe('partner passbook and listings', () => {
  it('totals expected, due and paid after TDS', () => {
    const t = passbookTotals([
      { amountPaise: 1_00_000_00, tdsPaise: 0, status: 'projected' },
      { amountPaise: 50_000_00, tdsPaise: 1_000_00, status: 'due' },
      { amountPaise: 20_000_00, tdsPaise: 400_00, status: 'invoiced' },
      { amountPaise: 30_000_00, tdsPaise: 600_00, status: 'paid' },
      { amountPaise: 10_000_00, tdsPaise: 200_00, status: 'settled' },
      { amountPaise: 99_00, tdsPaise: 0, status: 'cancelled' },
    ]);
    expect(t).toEqual({ expectedPaise: 1_00_000_00, duePaise: 70_000_00, paidPaise: 39_200_00, tdsPaise: 800_00 });
  });
  it('hides unit numbers in co-broke titles', () => {
    expect(maskUnitTitle('2 BHK in Lokhandwala, Flat 1204')).toBe('2 BHK in Lokhandwala');
    expect(maskUnitTitle('Office Unit No. B-305, Veera Desai Road')).toBe('Office, Veera Desai Road');
    expect(maskUnitTitle('3 BHK sea view, 1702')).toBe('3 BHK sea view');
    expect(maskUnitTitle('Bright 1 BHK near metro')).toBe('Bright 1 BHK near metro');
  });
});
