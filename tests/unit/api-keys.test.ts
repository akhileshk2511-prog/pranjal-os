// Public API: key generation, hashing and parsing, scopes, rate limiting and the generated OpenAPI document.
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { createLeadBody, formBody } from '@/app/api/v1/_lib/schemas';
import { buildOpenApi } from '@/app/api/v1/_lib/openapi';
import { rateLimit, resetRateLimits } from '@/lib/rate-limit';
import { generateApiKey, hashSecret, hasScope, keyFromHeaders, parseApiKey, verifySecret } from '@/modules/api-keys/service';

describe('API key hashing', () => {
  it('generates pos_{prefix}_{secret} and stores only the hash of the secret', () => {
    const k = generateApiKey();
    expect(k.key).toMatch(/^pos_[A-Za-z0-9]{10}_[A-Za-z0-9]{32}$/);
    const parsed = parseApiKey(k.key)!;
    expect(parsed.prefix).toBe(k.prefix);
    expect(k.hash).toBe(hashSecret(parsed.secret));
    expect(k.hash).not.toContain(parsed.secret);
    expect(k.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('keys are unique', () => {
    const set = new Set(Array.from({ length: 200 }, () => generateApiKey().key));
    expect(set.size).toBe(200);
  });

  it('verifies only the right secret', () => {
    const k = generateApiKey();
    const { secret } = parseApiKey(k.key)!;
    expect(verifySecret(secret, k.hash)).toBe(true);
    expect(verifySecret(secret.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')), k.hash)).toBe(false);
    expect(verifySecret(secret, 'not-hex')).toBe(false);
  });

  it('rejects malformed keys', () => {
    for (const bad of [null, '', 'pos_short_x', 'sk_live_abc', `pos_${'a'.repeat(10)}_${'b'.repeat(31)}`]) expect(parseApiKey(bad)).toBeNull();
  });

  it('reads the key from Bearer or X-API-Key', () => {
    expect(keyFromHeaders(new Headers({ authorization: 'Bearer pos_x' }))).toBe('pos_x');
    expect(keyFromHeaders(new Headers({ 'x-api-key': 'pos_y' }))).toBe('pos_y');
    expect(keyFromHeaders(new Headers())).toBeNull();
  });
});

describe('API key scopes', () => {
  it('grants only listed scopes, or all with *', () => {
    expect(hasScope(['leads:write'], 'leads:write')).toBe(true);
    expect(hasScope(['leads:write'], 'leads:read')).toBe(false);
    expect(hasScope(['listings:read'], 'leads:write')).toBe(false);
    expect(hasScope(['*'], 'campaigns:read')).toBe(true);
    expect(hasScope([], 'listings:read')).toBe(false);
  });
});

describe('rate limit (memory store)', () => {
  it('allows up to the limit in the window, then tells the caller when to retry', async () => {
    process.env.RATE_LIMIT_STORE = 'memory';
    await resetRateLimits();
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect((await rateLimit('k1', 3, 60_000, t0 + i)).ok).toBe(true);
    const blocked = await rateLimit('k1', 3, 60_000, t0 + 10);
    expect(blocked).toMatchObject({ ok: false, remaining: 0 });
    expect(blocked.retryAfter).toBe(60);
    expect((await rateLimit('k2', 3, 60_000, t0 + 10)).ok).toBe(true);
    expect((await rateLimit('k1', 3, 60_000, t0 + 60_001)).ok).toBe(true);
  });

  it('counts remaining', async () => {
    process.env.RATE_LIMIT_STORE = 'memory';
    await resetRateLimits();
    expect((await rateLimit('k', 5, 1000, 0)).remaining).toBe(4);
    expect((await rateLimit('k', 5, 1000, 1)).remaining).toBe(3);
  });
});

describe('request contracts', () => {
  it('accepts a valid lead and defaults source and consent purposes', () => {
    const r = createLeadBody.safeParse({ name: 'Test Person', phone: '+91 90000 01234', utm_campaign: 'skyline-hoarding', consent: { text: 'Agreed to be contacted' } });
    expect(r.success).toBe(true);
    expect(r.success && r.data.source).toBe('api');
    expect(r.success && r.data.consent.purposes).toEqual(['data_processing', 'transactional']);
  });

  it('rejects a lead without consent or with a bad phone', () => {
    expect(createLeadBody.safeParse({ name: 'Test Person', phone: '+91 90000 01234' }).success).toBe(false);
    expect(createLeadBody.safeParse({ name: 'Test Person', phone: '12345', consent: { text: 'Agreed' } }).success).toBe(false);
  });

  it('form needs consent ticked', () => {
    expect(formBody.safeParse({ name: 'Test Person', phone: '9000001234', consent: false }).success).toBe(false);
    expect(formBody.safeParse({ name: 'Test Person', phone: '9000001234', consent: true }).success).toBe(true);
  });
});

describe('OpenAPI document', () => {
  const doc = buildOpenApi('http://localhost:3020') as {
    openapi: string;
    servers: { url: string }[];
    paths: Record<string, Record<string, { responses: Record<string, unknown>; requestBody?: unknown }>>;
    components: { schemas: Record<string, { type?: string; properties?: Record<string, unknown>; required?: string[] }> };
  };

  it('is OpenAPI 3.1 with the v1 server and all paths', () => {
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.servers[0]!.url).toBe('http://localhost:3020/api/v1');
    expect(Object.keys(doc.paths).sort()).toEqual(['/forms/{formKey}', '/leads', '/leads/{code}', '/listings', '/whatsapp/messages', '/whatsapp/messages/{id}', '/whatsapp/templates']);
  });

  it('generates schemas from zod and every $ref resolves', () => {
    const lead = doc.components.schemas.CreateLead!;
    expect(lead.type).toBe('object');
    expect(lead.required).toEqual(expect.arrayContaining(['name', 'phone', 'consent']));
    expect(lead.properties).toHaveProperty('utm_campaign');
    const json = JSON.stringify(doc);
    const refs = [...json.matchAll(/"\$ref":"([^"]+)"/g)].map((m) => m[1]!);
    expect(refs.length).toBeGreaterThan(5);
    for (const r of refs) {
      expect(r.startsWith('#/components/schemas/')).toBe(true);
      expect(doc.components.schemas).toHaveProperty(r.slice('#/components/schemas/'.length));
    }
    expect(json).not.toContain('$defs');
  });

  it('every operation documents responses', () => {
    for (const ops of Object.values(doc.paths)) for (const op of Object.values(ops)) expect(Object.keys(op.responses).length).toBeGreaterThan(1);
  });
});
