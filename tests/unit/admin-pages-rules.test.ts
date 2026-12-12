// Pure rules behind the partner, reviews and insights staff screens.
import { describe, expect, it } from 'vitest';
import { canMove, commissionTotals, nextStatuses, validReraAgentNumber } from '@/modules/partners-admin/rules';
import { changePct, median, rentPerSqftPaise } from '@/modules/insights/rules';
import { monthLabel, npsByMonth, reviewRequestText, validGoogleReviewUrl } from '@/modules/reviews/rules';

describe('partner rules', () => {
  it('allows only forward or reinstating status changes', () => {
    expect(nextStatuses('invited')).toEqual(['kyc_pending', 'active', 'suspended']);
    expect(canMove('active', 'suspended')).toBe(true);
    expect(canMove('suspended', 'active')).toBe(true);
    expect(canMove('active', 'invited')).toBe(false);
    expect(canMove('kyc_pending', 'invited')).toBe(false);
  });
  it('checks MahaRERA agent numbers but allows empty', () => {
    expect(validReraAgentNumber('')).toBe(true);
    expect(validReraAgentNumber(null)).toBe(true);
    expect(validReraAgentNumber('A51800012345')).toBe(true);
    expect(validReraAgentNumber('P51800012345')).toBe(false);
    expect(validReraAgentNumber('A12')).toBe(false);
  });
  it('splits commission totals by status', () => {
    const t = commissionTotals([
      { status: 'due', amountPaise: 100 },
      { status: 'invoiced', amountPaise: 50 },
      { status: 'paid', amountPaise: 30 },
      { status: 'settled', amountPaise: 20 },
      { status: 'projected', amountPaise: 7 },
      { status: 'cancelled', amountPaise: 999 },
    ]);
    expect(t).toEqual({ outstandingPaise: 150, paidPaise: 50, projectedPaise: 7 });
  });
});

describe('reviews rules', () => {
  it('accepts Google review links over https only', () => {
    expect(validGoogleReviewUrl('https://g.page/r/abc/review')).toBe(true);
    expect(validGoogleReviewUrl('https://search.google.com/local/writereview?placeid=x')).toBe(true);
    expect(validGoogleReviewUrl('http://g.page/r/abc')).toBe(false);
    expect(validGoogleReviewUrl('https://example.com/review')).toBe(false);
    expect(validGoogleReviewUrl('not a url')).toBe(false);
  });
  it('writes a short request with the link and no dashes', () => {
    const t = reviewRequestText('Ravi', 'Demo Org', 'https://g.page/r/x');
    expect(t).toContain('Hi Ravi');
    expect(t).toContain('https://g.page/r/x');
    expect(t).not.toMatch(/[–—]/);
    expect(reviewRequestText(' ', 'Demo Org', 'https://g.page/r/x')).toContain('Hi there');
  });
  it('groups NPS by month, oldest first', () => {
    const r = npsByMonth([
      { month: '2026-11', score: 10 },
      { month: '2026-10', score: 3 },
      { month: '2026-11', score: 9 },
      { month: '2026-11', score: 5 },
    ]);
    expect(r.map((x) => x.month)).toEqual(['2026-10', '2026-11']);
    expect(r[0]).toMatchObject({ nps: -100, responses: 1 });
    expect(r[1]!.responses).toBe(3);
    expect(r[1]!.nps).toBe(33);
  });
  it('labels months in Indian English', () => {
    expect(monthLabel('2026-11')).toMatch(/Nov/);
    expect(monthLabel('2026-11')).toMatch(/2026/);
    expect(monthLabel('bad')).toBe('bad');
  });
});

describe('insights rules', () => {
  it('takes medians and ignores junk', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(3);
    expect(median([Number.NaN, 5])).toBe(5);
  });
  it('computes percentage change to one decimal', () => {
    expect(changePct(100, 110)).toBe(10);
    expect(changePct(300, 299)).toBe(-0.3);
    expect(changePct(0, 10)).toBeNull();
    expect(changePct(null, 10)).toBeNull();
  });
  it('derives rent per sq ft from rent and carpet area', () => {
    expect(rentPerSqftPaise(8_000_000, 800)).toBe(10_000);
    expect(rentPerSqftPaise(8_000_000, null)).toBeNull();
    expect(rentPerSqftPaise(null, 800)).toBeNull();
  });
});
