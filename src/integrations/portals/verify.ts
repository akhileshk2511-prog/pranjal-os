// Proof that a push really came from the portal: shared token or HMAC-SHA256 of the raw body.
import { createHmac, timingSafeEqual } from 'node:crypto';

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function hmacHex(secret: string, rawBody: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

export interface VerifyInput {
  mode: 'token' | 'hmac';
  secret: string;
  rawBody: string;
  /** Header value (token or signature). Signatures may be prefixed with "sha256=". */
  headerValue: string | null;
  /** Query string token, accepted in token mode for portals that cannot set headers. */
  queryToken: string | null;
}

export function verifyPush(v: VerifyInput): boolean {
  if (!v.secret) return false;
  if (v.mode === 'token') {
    const given = v.headerValue ?? v.queryToken;
    return !!given && safeEqual(given, v.secret);
  }
  if (!v.headerValue) return false;
  const sig = v.headerValue.replace(/^sha256=/i, '').toLowerCase();
  return safeEqual(sig, hmacHex(v.secret, v.rawBody));
}
