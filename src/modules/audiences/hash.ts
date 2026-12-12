// Normalise and hash contact identifiers for ad platforms. Phones go to E.164 first (+919820012345),
// emails are trimmed and lowercased. Meta hashes the phone digits without the plus; Google keeps it.
import { sha256 } from '@/integrations/ads/conversions';
import { normalisePhone } from '@/lib/format';

export function normaliseEmail(email: string | null | undefined): string | null {
  const e = email?.trim().toLowerCase();
  return e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

export function toE164(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const t = phone.trim();
  if (/^\+[1-9]\d{7,14}$/.test(t.replace(/[\s-]/g, ''))) return t.replace(/[\s-]/g, '');
  return normalisePhone(t);
}

export interface Identifiers {
  phone?: string | null;
  email?: string | null;
}

export function hashForMeta(i: Identifiers): { ph?: string; em?: string } {
  const p = toE164(i.phone);
  const e = normaliseEmail(i.email);
  return { ...(p ? { ph: sha256(p.slice(1)) } : {}), ...(e ? { em: sha256(e) } : {}) };
}

export function hashForGoogle(i: Identifiers): { hashedPhoneNumber?: string; hashedEmail?: string } {
  const p = toE164(i.phone);
  const e = normaliseEmail(i.email);
  return { ...(p ? { hashedPhoneNumber: sha256(p) } : {}), ...(e ? { hashedEmail: sha256(e) } : {}) };
}
