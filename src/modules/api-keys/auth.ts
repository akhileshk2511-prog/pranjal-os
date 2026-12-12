// Authenticates public REST v1 calls by API key: lookup by prefix (owner connection, cross-org), constant-time
// hash check, scope check, per-key rate limit, throttled lastUsedAt. Returns the org the key belongs to.
import 'server-only';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { apiKeys } from '@/db/schema';
import { writeAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { hasScope, keyFromHeaders, parseApiKey, verifySecret, type ApiScope } from './service';

export interface ApiPrincipal {
  keyId: string;
  orgId: string;
  name: string;
  scopes: string[];
}

export type ApiAuth = { ok: true; principal: ApiPrincipal; headers: Record<string, string> } | { ok: false; response: Response };

/** Requests per minute per key. */
export const API_RATE_PER_MIN = Number(process.env.API_RATE_PER_MIN ?? 120);

const lastTouched = new Map<string, number>();

export function apiError(status: number, code: string, message: string, extra?: Record<string, unknown>, headers?: Record<string, string>): Response {
  return Response.json({ error: { code, message, ...extra } }, { status, headers });
}

export async function authenticateApi(req: Request, scope: ApiScope): Promise<ApiAuth> {
  const parsed = parseApiKey(keyFromHeaders(req.headers));
  if (!parsed) return { ok: false, response: apiError(401, 'unauthorised', 'Send a valid API key in the Authorization: Bearer header') };
  const [k] = await ownerDb()
    .select({
      id: apiKeys.id, orgId: apiKeys.organisationId, name: apiKeys.name, hash: apiKeys.keyHash, scopes: apiKeys.scopes,
      revokedAt: apiKeys.revokedAt, expiresAt: apiKeys.expiresAt,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.prefix, parsed.prefix), isNull(apiKeys.deletedAt)))
    .limit(1);
  if (!k || !verifySecret(parsed.secret, k.hash)) return { ok: false, response: apiError(401, 'unauthorised', 'Unknown API key') };
  if (k.revokedAt) return { ok: false, response: apiError(401, 'revoked', 'This API key was revoked') };
  if (k.expiresAt && k.expiresAt.getTime() < Date.now()) return { ok: false, response: apiError(401, 'expired', 'This API key has expired') };
  if (!hasScope(k.scopes, scope)) return { ok: false, response: apiError(403, 'forbidden', `This key lacks the ${scope} scope`) };

  const rl = await rateLimit(`api:${k.id}`, API_RATE_PER_MIN, 60_000);
  const headers = { 'X-RateLimit-Limit': String(rl.limit), 'X-RateLimit-Remaining': String(rl.remaining) };
  if (!rl.ok) {
    return {
      ok: false,
      response: apiError(429, 'rate_limited', 'Too many requests, slow down', { retryAfter: rl.retryAfter }, { ...headers, 'Retry-After': String(rl.retryAfter) }),
    };
  }
  const now = Date.now();
  if (now - (lastTouched.get(k.id) ?? 0) > 60_000) {
    lastTouched.set(k.id, now);
    void ownerDb().update(apiKeys).set({ lastUsedAt: sql`now()` }).where(eq(apiKeys.id, k.id)).catch(() => {});
  }
  return { ok: true, principal: { keyId: k.id, orgId: k.orgId, name: k.name, scopes: k.scopes }, headers };
}

/** Audit an API call against the key (actor type api_key). */
export async function auditApi(
  p: ApiPrincipal,
  e: { action: 'create' | 'export' | 'view_sensitive'; entityType: string; entityId?: string | null; summary: string; req: Request },
): Promise<void> {
  await withOrg({ orgId: p.orgId }, (tx) =>
    writeAudit(tx, {
      orgId: p.orgId,
      actorType: 'api_key',
      actorId: p.keyId,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId ?? null,
      summary: e.summary,
      ip: clientIp(e.req),
      userAgent: e.req.headers.get('user-agent')?.slice(0, 500) ?? null,
    }),
  );
}

export function clientIp(req: Request): string | null {
  const f = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = f || req.headers.get('x-real-ip') || null;
  return ip && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : null;
}
