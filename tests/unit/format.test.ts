import { describe, expect, it } from 'vitest';
import {
  formatArea,
  formatBhk,
  formatDate,
  formatFloor,
  formatINR,
  formatINRCompact,
  formatINRRange,
  formatPerSqft,
  formatPhone,
  formatRelative,
  formatRent,
  formatTime,
  maskPhone,
  normalisePhone,
  parseINR,
} from '../../src/lib/format';

const r = (rupees: number) => rupees * 100;

describe('money', () => {
  it('formats full Indian grouping', () => {
    expect(formatINR(r(1_25_00_000))).toBe('₹1,25,00,000');
    expect(formatINR(r(85_000))).toBe('₹85,000');
    expect(formatINR(r(12_50_000.5), { showPaise: true })).toBe('₹12,50,000.50');
  });
  it('formats compact', () => {
    expect(formatINRCompact(r(1_25_00_000))).toBe('₹1.25 Cr');
    expect(formatINRCompact(r(4_00_00_000))).toBe('₹4 Cr');
    expect(formatINRCompact(r(85_00_000))).toBe('₹85 L');
    expect(formatINRCompact(r(62_50_000))).toBe('₹62.5 L');
    expect(formatINRCompact(r(85_000))).toBe('₹85K');
    expect(formatINRCompact(r(1_10_000))).toBe('₹1.1 L');
    expect(formatINRCompact(r(500))).toBe('₹500');
  });
  it('formats rent, ranges, per sq ft', () => {
    expect(formatRent(r(85_000))).toBe('₹85K/month');
    expect(formatINRRange(r(1_20_00_000), r(4_00_00_000))).toBe('₹1.2 Cr to ₹4 Cr');
    expect(formatINRRange(r(70_000), r(1_10_000), { perMonth: true })).toBe('₹70K to ₹1.1 L/month');
    expect(formatPerSqft(r(41_400))).toBe('₹41,400/sq ft');
  });
  it('parses shorthand into paise', () => {
    expect(parseINR('1.25 cr')).toBe(r(1_25_00_000));
    expect(parseINR('125 lakh')).toBe(r(1_25_00_000));
    expect(parseINR('85k')).toBe(r(85_000));
    expect(parseINR('₹1,25,00,000')).toBe(r(1_25_00_000));
    expect(parseINR('abc')).toBeNull();
  });
});

describe('property facts', () => {
  it('formats area, bhk, floor', () => {
    expect(formatArea(1050, 'carpet')).toBe('1,050 sq ft carpet');
    expect(formatBhk(2)).toBe('2 BHK');
    expect(formatBhk(1, 'rk')).toBe('1 RK');
    expect(formatFloor(7, 22)).toBe('Floor 7 of 22');
    expect(formatFloor(0, 4)).toBe('Ground of 4');
  });
});

describe('dates in IST', () => {
  it('formats date and time', () => {
    const d = new Date('2026-12-11T11:00:00Z'); // 4:30 PM IST
    expect(formatDate(d)).toBe('11 Dec 2026');
    expect(formatTime(d)).toBe('4:30 PM');
  });
  it('formats relative', () => {
    const now = new Date('2026-12-11T11:00:00Z');
    expect(formatRelative(new Date(now.getTime() - 20_000), now)).toBe('Just now');
    expect(formatRelative(new Date(now.getTime() - 5 * 60_000), now)).toBe('5 min ago');
    expect(formatRelative(new Date('2026-12-10T11:00:00Z'), now)).toBe('Yesterday, 4:30 PM');
    expect(formatRelative(new Date('2026-12-01T11:00:00Z'), now)).toBe('1 Dec 2026');
  });
});

describe('phones', () => {
  it('normalises, formats and masks', () => {
    expect(normalisePhone('98200 12345')).toBe('+919820012345');
    expect(normalisePhone('+91-98200-12345')).toBe('+919820012345');
    expect(normalisePhone('123')).toBeNull();
    expect(formatPhone('+919820012345')).toBe('+91 98200 12345');
    expect(maskPhone('+919820012345')).toBe('+91 98XXX XX345');
  });
});
