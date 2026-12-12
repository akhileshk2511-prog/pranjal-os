// API keys: "pos_{prefix}_{secret}". Only sha256(secret) is stored; the full key is shown once.
// Lookup is by the unique prefix, then a constant-time hash compare.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const API_SCOPES = ['leads:write', 'leads:read', 'listings:read', 'campaigns:read'] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const SCOPE_LABEL: Record<ApiScope, string> = {
  'leads:write': 'Create leads',
  'leads:read': 'Read leads',
  'listings:read': 'Read published listings',
  'campaigns:read': 'Read campaigns',
};

const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomString(len: number): string {
  const bytes = randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i]! % ALPHABET.length];
  return out;
}

export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

export interface NewKey {
  key: string;
  prefix: string;
  hash: string;
}

export function generateApiKey(): NewKey {
  const prefix = randomString(10);
  const secret = randomString(32);
  return { key: `pos_${prefix}_${secret}`, prefix, hash: hashSecret(secret) };
}

export function parseApiKey(raw: string | null | undefined): { prefix: string; secret: string } | null {
  if (!raw) return null;
  const m = /^pos_([A-Za-z0-9]{10})_([A-Za-z0-9]{32})$/.exec(raw.trim());
  return m ? { prefix: m[1]!, secret: m[2]! } : null;
}

export function verifySecret(secret: string, storedHash: string): boolean {
  const a = Buffer.from(hashSecret(secret), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hasScope(granted: readonly string[], needed: ApiScope): boolean {
  return granted.includes(needed) || granted.includes('*');
}

/** Key from "Authorization: Bearer pos_..." or "X-API-Key: pos_...". */
export function keyFromHeaders(h: Headers): string | null {
  const auth = h.get('authorization');
  if (auth?.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return h.get('x-api-key');
}
