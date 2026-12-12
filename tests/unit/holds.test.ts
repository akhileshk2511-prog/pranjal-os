import { describe, expect, it } from 'vitest';
import {
  canBook, canHold, effectiveStatus, extendExpiry, formatCountdown, holdExpiry, holdLabel, holdLimitMin, isHoldExpired, manualMoves,
  HOLD_MAX_AGENT_MIN, HOLD_MAX_MANAGER_MIN,
} from '@/modules/inventory/service';

const now = new Date('2026-12-12T06:00:00Z');
const later = (min: number) => new Date(now.getTime() + min * 60_000);

describe('holds', () => {
  it('an expired hold reads as available and can be held again', () => {
    const u = { status: 'hold' as const, holdExpiresAt: later(-1) };
    expect(isHoldExpired(u, now)).toBe(true);
    expect(effectiveStatus(u, now)).toBe('available');
    expect(canHold(u, now)).toEqual({ ok: true });
  });
  it('a live hold blocks other holds; booked, sold and unreleased units cannot be held', () => {
    expect(canHold({ status: 'hold', holdExpiresAt: later(10) }, now)).toMatchObject({ ok: false, error: 'Someone else is holding this unit' });
    expect(canHold({ status: 'booked', holdExpiresAt: null }, now)).toMatchObject({ ok: false, error: 'This unit is booked' });
    expect(canHold({ status: 'not_released', holdExpiresAt: null }, now)).toMatchObject({ ok: false });
    expect(canHold({ status: 'available', holdExpiresAt: null }, now)).toEqual({ ok: true });
  });
  it('limits hold length by role and caps extensions', () => {
    expect(holdLimitMin('own')).toBe(HOLD_MAX_AGENT_MIN);
    expect(holdLimitMin('all')).toBe(HOLD_MAX_MANAGER_MIN);
    expect(holdExpiry(now, 30)).toEqual(later(30));
    expect(extendExpiry(later(20), now, 30, 24 * 60)).toEqual(later(50));
    expect(extendExpiry(later(23 * 60), now, 120, 24 * 60)).toEqual(later(24 * 60));
    expect(extendExpiry(later(-5), now, 30, 24 * 60)).toEqual(later(30));
  });
  it('booking respects who the unit is held for', () => {
    expect(canBook({ status: 'hold', holdExpiresAt: later(5), holdLeadId: 'a' }, 'b', now)).toMatchObject({ ok: false });
    expect(canBook({ status: 'hold', holdExpiresAt: later(5), holdLeadId: 'a' }, 'a', now)).toEqual({ ok: true });
    expect(canBook({ status: 'sold', holdExpiresAt: null }, 'a', now)).toMatchObject({ ok: false });
  });
  it('manual status moves never touch holds or bookings', () => {
    expect(manualMoves('available')).toEqual(['blocked', 'not_released']);
    expect(manualMoves('hold')).toEqual([]);
    expect(manualMoves('booked')).toEqual([]);
  });
  it('formats countdowns and labels', () => {
    expect(formatCountdown(29 * 60_000 + 59_000)).toBe('29:59');
    expect(formatCountdown(3_909_000)).toBe('1:05:09');
    expect(formatCountdown(2 * 86_400_000 + 3 * 3_600_000)).toBe('2 d 3 h');
    expect(formatCountdown(-1)).toBe('0:00');
    expect(holdLabel(30)).toBe('30 min');
    expect(holdLabel(120)).toBe('2 h');
    expect(holdLabel(1440)).toBe('1 day');
    expect(holdLabel(2880)).toBe('2 days');
  });
});
