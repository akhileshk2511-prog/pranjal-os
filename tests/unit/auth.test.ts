import { describe, expect, it } from 'vitest';
import { generateOtp, generateToken, hashPassword, hashToken, normalizePhone, safeEqualHex, verifyPassword } from '@/lib/auth/crypto';

describe('auth crypto', () => {
  it('hashes and verifies passwords with bcrypt', async () => {
    const hash = await hashPassword('Pranjal@2026');
    expect(hash).toMatch(/^\$2[aby]\$/);
    expect(hash).not.toContain('Pranjal@2026');
    expect(await verifyPassword('Pranjal@2026', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
  });

  it('generates unique url-safe tokens and stores only their sha256', () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const h = hashToken(a);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).toBe(h);
    expect(safeEqualHex(h, hashToken(a))).toBe(true);
    expect(safeEqualHex(h, hashToken(b))).toBe(false);
  });

  it('generates 6-digit OTPs', () => {
    for (let i = 0; i < 50; i++) expect(generateOtp()).toMatch(/^\d{6}$/);
  });

  it('normalises Indian mobile numbers to E.164', () => {
    expect(normalizePhone('+91 90000 00001')).toBe('+919000000001');
    expect(normalizePhone('09000000001')).toBe('+919000000001');
    expect(normalizePhone('9000000001')).toBe('+919000000001');
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('5000000001')).toBeNull();
  });
});
