// Server-side helpers: read attribution cookies and sign the returning-lead cookie.
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { decodeTouch, FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE, LEAD_COOKIE, type Touch } from './touch';

export async function readTouches(): Promise<{ first?: Touch; last?: Touch }> {
  const jar = await cookies();
  return { first: decodeTouch(jar.get(FIRST_TOUCH_COOKIE)?.value), last: decodeTouch(jar.get(LAST_TOUCH_COOKIE)?.value) };
}

export async function requestMeta(): Promise<{ ip?: string; userAgent?: string; referer?: string }> {
  const h = await headers();
  const fwd = h.get('x-forwarded-for')?.split(',')[0]?.trim();
  return { ip: fwd || h.get('x-real-ip') || undefined, userAgent: h.get('user-agent')?.slice(0, 500) ?? undefined, referer: h.get('referer') ?? undefined };
}

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error('AUTH_SECRET is not set');
  return s;
}

/** "<leadId>.<hmac>" so a visitor cannot attach clicks to someone else's lead. */
export function signLeadId(leadId: string): string {
  const mac = createHmac('sha256', secret()).update(`lead:${leadId}`).digest('base64url').slice(0, 32);
  return `${leadId}.${mac}`;
}

export function verifyLeadCookie(raw: string | undefined): string | null {
  if (!raw) return null;
  const [id, mac] = raw.split('.');
  if (!id || !mac || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const expected = signLeadId(id).split('.')[1]!;
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

export async function setLeadCookie(leadId: string): Promise<void> {
  const jar = await cookies();
  jar.set(LEAD_COOKIE, signLeadId(leadId), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 180 });
}

export async function readLeadCookie(): Promise<string | null> {
  return verifyLeadCookie((await cookies()).get(LEAD_COOKIE)?.value);
}
