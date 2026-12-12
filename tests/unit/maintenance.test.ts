import { describe, expect, it } from 'vitest';
import { canMove, isBreached, needsOwnerApproval, nextStatuses, responseDue, validateTransition, visibleTo } from '@/modules/maintenance/service';

describe('maintenance rules', () => {
  it('follows the status flow', () => {
    expect(canMove('open', 'in_progress')).toBe(true);
    expect(canMove('open', 'closed')).toBe(false);
    expect(canMove('resolved', 'in_progress')).toBe(true); // reopened when the fix did not hold
    expect(nextStatuses('closed')).toEqual([]);
  });

  it('needs the owner above ₹5,000 until approved', () => {
    expect(needsOwnerApproval(5_000_00, null)).toBe(false);
    expect(needsOwnerApproval(5_000_01, null)).toBe(true);
    expect(needsOwnerApproval(18_000_00, '2026-12-01')).toBe(false);
    expect(needsOwnerApproval(null, null)).toBe(false);
    const r = { status: 'acknowledged' as const, estimatePaise: 18_000_00, ownerApprovedAt: null, actualCostPaise: null };
    expect(validateTransition(r, 'in_progress')).toMatch(/owner/);
    expect(validateTransition({ ...r, ownerApprovedAt: '2026-12-01' }, 'in_progress')).toBeNull();
  });

  it('cannot close without a final bill', () => {
    const r = { status: 'resolved' as const, estimatePaise: null, ownerApprovedAt: null, actualCostPaise: null };
    expect(validateTransition(r, 'closed')).toMatch(/final bill/);
    expect(validateTransition({ ...r, actualCostPaise: 0 }, 'closed')).toBeNull();
  });

  it('response targets by priority', () => {
    const created = new Date('2026-12-12T09:00:00Z');
    expect(responseDue(created, 'urgent').toISOString()).toBe('2026-12-12T13:00:00.000Z');
    expect(isBreached({ status: 'open', priority: 'urgent', createdAt: created }, new Date('2026-12-12T14:00:00Z'))).toBe(true);
    expect(isBreached({ status: 'resolved', priority: 'urgent', createdAt: created }, new Date('2026-12-12T14:00:00Z'))).toBe(false);
    expect(isBreached({ status: 'open', priority: 'normal', createdAt: created }, new Date('2026-12-12T14:00:00Z'))).toBe(false);
  });

  it('visibility flags', () => {
    expect(visibleTo({ visibleToTenant: false, visibleToLandlord: true }, 'tenant')).toBe(false);
    expect(visibleTo({ visibleToTenant: false, visibleToLandlord: true }, 'landlord')).toBe(true);
  });
});
