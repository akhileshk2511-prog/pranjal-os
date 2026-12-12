// Kiosk device credentials. A paired tablet holds "kio_{prefix}_{secret}" in an httpOnly cookie; the server keeps
// only sha256(secret) in api_keys (scopes mark it as a kiosk and pin its branch). The kiosk principal is not a
// staff session: its only permission is walk_ins.create, checked by kioskCan() on every request.
import { randomBytes } from 'node:crypto';
import type { AppModule, PermAction, PermissionMap } from '@/lib/auth/types';
import { hashSecret, verifySecret } from '@/modules/api-keys/service';

export const KIOSK_COOKIE = 'pos_kiosk';
export const KIOSK_SCOPE = 'kiosk:walk_ins.create';
const BRANCH_PREFIX = 'kiosk:branch:';
export const PAIRING_TTL_MS = 15 * 60_000;

/** The whole permission set of the kiosk role. Nothing else is ever granted. */
export const KIOSK_PERMISSIONS: PermissionMap = { walk_ins: { create: 'branch' } };

export function kioskCan(module: AppModule, perm: PermAction): boolean {
  return !!KIOSK_PERMISSIONS[module]?.[perm];
}

export function isKioskScopes(scopes: readonly string[]): boolean {
  return scopes.includes(KIOSK_SCOPE);
}

export function kioskScopes(branchId: string | null): string[] {
  return branchId ? [KIOSK_SCOPE, `${BRANCH_PREFIX}${branchId}`] : [KIOSK_SCOPE];
}

export function branchFromScopes(scopes: readonly string[]): string | null {
  const s = scopes.find((x) => x.startsWith(BRANCH_PREFIX));
  return s ? s.slice(BRANCH_PREFIX.length) : null;
}

const ALNUM = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I

function pick(alphabet: string, len: number): string {
  const bytes = randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[bytes[i]! % alphabet.length];
  return out;
}

export interface KioskToken {
  token: string;
  prefix: string;
  hash: string;
}

export function generateKioskToken(): KioskToken {
  const prefix = pick(ALNUM, 10);
  const secret = pick(ALNUM, 32);
  return { token: `kio_${prefix}_${secret}`, prefix, hash: hashSecret(secret) };
}

export function parseKioskToken(raw: string | null | undefined): { prefix: string; secret: string } | null {
  if (!raw) return null;
  const m = /^kio_([A-Za-z0-9]{10})_([A-Za-z0-9]{32})$/.exec(raw.trim());
  return m ? { prefix: m[1]!, secret: m[2]! } : null;
}

export function verifyKioskSecret(secret: string, storedHash: string): boolean {
  return verifySecret(secret, storedHash);
}

/** Unusable placeholder hash for a device that has not been paired yet. */
export function unpairedHash(): string {
  return hashSecret(`unpaired:${pick(ALNUM, 32)}`);
}

/** "K7M4-Q2PX": 8 characters a person can read off a laptop and type on a tablet. */
export function generatePairingCode(): string {
  const c = pick(CODE_ALPHABET, 8);
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

/** Uppercases and strips spaces and dashes, so "k7m4 q2px" matches "K7M4-Q2PX". */
export function normalisePairingCode(input: string): string | null {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.length !== 8 || [...s].some((ch) => !CODE_ALPHABET.includes(ch))) return null;
  return s;
}

export function hashPairingCode(code: string): string {
  return hashSecret(`pair:${normalisePairingCode(code) ?? code}`);
}
