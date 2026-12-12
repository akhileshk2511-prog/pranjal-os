// Signed tokens for unsubscribe links and email click redirects (no database lookup needed to verify).
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { OutChannel } from './eligibility';

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error('AUTH_SECRET is not set');
  return s;
}

function mac(data: string, len = 22): string {
  return createHmac('sha256', secret()).update(data).digest('base64url').slice(0, len);
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export interface UnsubscribePayload {
  orgId: string;
  contactId: string;
  channel: OutChannel;
}

const CH: Record<OutChannel, string> = { email: 'e', sms: 's', whatsapp: 'w' };
const CH_REV: Record<string, OutChannel> = { e: 'email', s: 'sms', w: 'whatsapp' };

export function unsubscribeToken(p: UnsubscribePayload): string {
  const body = Buffer.from(`${p.orgId}.${p.contactId}.${CH[p.channel]}`).toString('base64url');
  return `${body}.${mac(`unsub:${body}`)}`;
}

export function verifyUnsubscribeToken(token: string): UnsubscribePayload | null {
  const [body, sig] = token.split('.');
  if (!body || !sig || !safeEqual(sig, mac(`unsub:${body}`))) return null;
  const [orgId, contactId, ch] = Buffer.from(body, 'base64url').toString().split('.');
  const channel = ch ? CH_REV[ch] : undefined;
  if (!orgId || !contactId || !channel) return null;
  return { orgId, contactId, channel };
}

export function signClick(code: string, url: string): string {
  return mac(`click:${code}:${url}`, 16);
}

export function verifyClick(code: string, url: string, sig: string): boolean {
  return safeEqual(sig, signClick(code, url));
}
