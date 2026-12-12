// M16-D: encryption at rest, security headers, cross-site guard and the rate limiter.
import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { dataKey, isSealed, open, openFields, seal, sealFields } from '@/lib/security/crypto';
import { contentSecurityPolicy, securityHeaders } from '@/lib/security/headers';
import { guardMutation, isSameOrigin, MB } from '@/lib/security/request-guard';
import { hit, memoryHit, peek, slidingCount } from '@/lib/security/rate-limit-store';

describe('crypto', () => {
  const key = randomBytes(32);
  it('round trips and binds to its context', () => {
    const s = seal('whsec_123', 'secret', key);
    expect(isSealed(s)).toBe(true);
    expect(s).not.toContain('whsec_123');
    expect(open(s, 'secret', key)).toBe('whsec_123');
    expect(() => open(s, 'verifyToken', key)).toThrow();
  });
  it('detects tampering and passes plain legacy values through', () => {
    const s = seal('abc', '', key);
    const bad = s.slice(0, -2) + (s.endsWith('A') ? 'B' : 'A') + s.slice(-1);
    expect(() => open(bad, '', key)).toThrow();
    expect(open('plain-old-secret', '', key)).toBe('plain-old-secret');
  });
  it('seals only the named fields', () => {
    const c = sealFields({ secret: 's1', formMappings: { a: 1 } }, ['secret', 'verifyToken'], key);
    expect(isSealed(c.secret)).toBe(true);
    expect(c.formMappings).toEqual({ a: 1 });
    expect(openFields(c, ['secret'], key).secret).toBe('s1');
  });
  it('refuses to derive a key in production', () => {
    expect(() => dataKey({ NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(32) } as NodeJS.ProcessEnv)).toThrow(/DATA_ENCRYPTION_KEY/);
    expect(dataKey({ NODE_ENV: 'production', DATA_ENCRYPTION_KEY: 'ab'.repeat(32) } as NodeJS.ProcessEnv)).toHaveLength(32);
  });
});

describe('headers', () => {
  it('locks framing, objects and base uri; HSTS only in production', () => {
    const csp = contentSecurityPolicy({ NODE_ENV: 'production' });
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain('unsafe-eval');
    expect(securityHeaders({ NODE_ENV: 'production' }).some((h) => h.key === 'Strict-Transport-Security')).toBe(true);
    expect(securityHeaders({ NODE_ENV: 'development' }).some((h) => h.key === 'Strict-Transport-Security')).toBe(false);
  });
});

describe('request guard', () => {
  const req = (h: Record<string, string>, len?: number) =>
    new Request('http://localhost:3000/api/media/upload', { method: 'POST', headers: { host: 'localhost:3000', ...h, ...(len ? { 'content-length': String(len) } : {}) } });
  it('allows same origin and refuses cross-site posts', () => {
    expect(isSameOrigin(req({ origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }))).toBe(true);
    expect(isSameOrigin(req({ origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }))).toBe(false);
    expect(isSameOrigin(req({ origin: 'https://evil.example' }))).toBe(false);
    expect(isSameOrigin(req({ origin: 'null' }))).toBe(false);
    expect(isSameOrigin(req({}))).toBe(true);
  });
  it('refuses oversized bodies before reading them', async () => {
    const r = guardMutation(req({ origin: 'http://localhost:3000' }, 61 * MB), 60 * MB);
    expect(r?.status).toBe(413);
    expect(guardMutation(req({ origin: 'http://localhost:3000' }, 1024), 60 * MB)).toBeNull();
  });
});

describe('rate limiter', () => {
  it('memory store blocks after the limit and frees after the window', () => {
    const k = `t:${Math.random()}`;
    for (let i = 0; i < 3; i++) expect(memoryHit(k, 3, 1000, 10_000 + i).ok).toBe(true);
    expect(memoryHit(k, 3, 1000, 10_010).ok).toBe(false);
    expect(memoryHit(k, 3, 1000, 11_500).ok).toBe(true);
  });
  it('weights the previous window by its overlap', () => {
    expect(slidingCount(2, 10, 0, 1000)).toBe(12);
    expect(slidingCount(2, 10, 500, 1000)).toBe(7);
    expect(slidingCount(2, 10, 1000, 1000)).toBe(2);
  });
  it('peek counts failures without recording a hit', async () => {
    const prev = process.env.RATE_LIMIT_STORE;
    process.env.RATE_LIMIT_STORE = 'memory';
    try {
      const k = `fail:${Math.random()}`;
      for (let i = 0; i < 3; i++) expect((await peek(k, 2, 60_000)).ok).toBe(true);
      await hit(k, 1e6, 60_000);
      await hit(k, 1e6, 60_000);
      expect((await peek(k, 2, 60_000)).ok).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.RATE_LIMIT_STORE;
      else process.env.RATE_LIMIT_STORE = prev;
    }
  });
});
