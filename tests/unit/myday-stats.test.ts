import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
const { istDayBounds } = await import('@/modules/myday/stats');

describe('istDayBounds', () => {
  it('starts the day at midnight India time', () => {
    // 12 Dec 2026, 02:00 IST is still 11 Dec in UTC.
    const b = istDayBounds(new Date('2026-12-11T20:30:00Z'));
    expect(b.today.toISOString()).toBe('2026-12-11T18:30:00.000Z');
    expect(b.yesterday.toISOString()).toBe('2026-12-10T18:30:00.000Z');
    expect(b.tomorrow.toISOString()).toBe('2026-12-12T18:30:00.000Z');
  });
  it('late evening UTC belongs to the next IST day', () => {
    const b = istDayBounds(new Date('2026-12-12T19:00:00Z'));
    expect(b.today.toISOString()).toBe('2026-12-12T18:30:00.000Z');
  });
});
