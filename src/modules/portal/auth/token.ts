// Portal session cookie: a signed, stateless token (no table needed). Pure: no Next or DB imports, unit tested.
//   value = base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload, AUTH_SECRET))
// Revocation: every request re-reads the portal user row, so deactivating a portal user signs them out at once.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const PORTAL_COOKIE = 'pos_portal';
export const PORTAL_SESSION_DAYS = 30;
export const PORTAL_KINDS = ['owner', 'tenant', 'buyer', 'partner'] as const;
export type PortalKind = (typeof PORTAL_KINDS)[number];

export interface PortalTokenPayload {
  /** portal_users.id */
  u: string;
  /** organisation id */
  o: string;
  /** phone in E.164 */
  p: string;
  /** expiry, epoch seconds */
  e: number;
}

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error('AUTH_SECRET is not set (needed for portal sessions)');
  return s;
}

function mac(body: string, key: string): string {
  return createHmac('sha256', `portal:${key}`).update(body).digest('base64url');
}

export function signPortalToken(p: Omit<PortalTokenPayload, 'e'>, now = Date.now(), days = PORTAL_SESSION_DAYS, key = secret()): { value: string; expiresAt: Date } {
  const e = Math.floor(now / 1000) + days * 86_400;
  const body = Buffer.from(JSON.stringify({ ...p, e })).toString('base64url');
  return { value: `${body}.${mac(body, key)}`, expiresAt: new Date(e * 1000) };
}

const UUID = /^[0-9a-f-]{36}$/i;

export function verifyPortalToken(value: string | undefined | null, now = Date.now(), key = secret()): PortalTokenPayload | null {
  if (!value || value.length > 1024) return null;
  const dot = value.indexOf('.');
  if (dot < 1) return null;
  const body = value.slice(0, dot);
  const sig = Buffer.from(value.slice(dot + 1));
  const want = Buffer.from(mac(body, key));
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<PortalTokenPayload>;
    if (typeof p.u !== 'string' || !UUID.test(p.u) || typeof p.o !== 'string' || !UUID.test(p.o) || typeof p.p !== 'string' || typeof p.e !== 'number') return null;
    if (p.e * 1000 <= now) return null;
    return { u: p.u, o: p.o, p: p.p, e: p.e };
  } catch {
    return null;
  }
}

/** Where each portal kind lands after sign in. Tenant and buyer share one portal. */
export function portalHome(kind: PortalKind): string {
  return kind === 'owner' ? '/portal/owner' : kind === 'partner' ? '/portal/partner' : '/portal/tenant';
}

/** Only same-site portal paths are allowed as ?next= targets. */
export function safePortalNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/portal/') || next.startsWith('//') || next.includes('\\') || next.startsWith('/portal/login')) return null;
  return next;
}
