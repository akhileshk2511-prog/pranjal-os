import { describe, expect, it } from 'vitest';
import { absorption, buildGrid, statusCounts } from '@/modules/inventory/service';

describe('inventory grid', () => {
  it('puts the top floor first and sorts unit numbers naturally', () => {
    const units = [
      { id: '1', floorNumber: 1, unitNumber: '110' },
      { id: '2', floorNumber: 1, unitNumber: '102' },
      { id: '3', floorNumber: 2, unitNumber: '201' },
      { id: '4', floorNumber: 1, unitNumber: '101' },
    ];
    const g = buildGrid(units);
    expect(g.map((r) => r.floor)).toEqual([2, 1]);
    expect(g[1]!.units.map((u) => u.unitNumber)).toEqual(['101', '102', '110']);
  });
  it('builds a 500 unit grid fast', () => {
    const units = Array.from({ length: 500 }, (_, i) => ({ id: String(i), floorNumber: Math.floor(i / 10) + 1, unitNumber: String((Math.floor(i / 10) + 1) * 100 + (i % 10) + 1) }));
    const t = performance.now();
    const g = buildGrid(units);
    expect(performance.now() - t).toBeLessThan(20);
    expect(g).toHaveLength(50);
    expect(g[0]!.floor).toBe(50);
  });
  it('counts statuses with expired holds as available, and absorption', () => {
    const now = new Date('2026-12-12T00:00:00Z');
    const c = statusCounts(
      [
        { status: 'available', holdExpiresAt: null },
        { status: 'hold', holdExpiresAt: new Date('2026-12-11T00:00:00Z') },
        { status: 'hold', holdExpiresAt: new Date('2026-12-13T00:00:00Z') },
        { status: 'booked', holdExpiresAt: null },
        { status: 'not_released', holdExpiresAt: null },
      ],
      now,
    );
    expect(c).toEqual({ available: 2, hold: 1, booked: 1, sold: 0, blocked: 0, not_released: 1 });
    expect(absorption(c)).toBe(25);
  });
});
