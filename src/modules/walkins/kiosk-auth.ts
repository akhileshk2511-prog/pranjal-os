// Kiosk device pairing and request authentication (server only).
//   Director: createDevice() -> pairing code (15 min, single use) shown once, plus a QR of /kiosk/pair?code=...
//   Tablet:   pairDevice(code) -> rotates the device secret and sets the httpOnly kiosk cookie (1 year).
//   Requests: resolveKiosk() -> { keyId, orgId, branchId } or null. Revoking the device stops it at once.
// Device rows live in api_keys (scopes mark them as kiosks); pairing codes in otp_challenges (purpose kiosk).
import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { and, eq, gt, isNull, like, sql } from 'drizzle-orm';
import { ownerDb, type Tx } from '@/db/client';
import { apiKeys, branches, otpChallenges } from '@/db/schema';
import {
  KIOSK_COOKIE, PAIRING_TTL_MS, branchFromScopes, generateKioskToken, generatePairingCode, hashPairingCode, isKioskScopes,
  kioskScopes, normalisePairingCode, parseKioskToken, unpairedHash, verifyKioskSecret,
} from './kiosk-token';

export interface KioskPrincipal {
  keyId: string;
  orgId: string;
  branchId: string | null;
  name: string;
}

const PAIR_PREFIX = 'pair:';

function placeholderPrefix(): string {
  return generateKioskToken().prefix;
}

/** Creates a device row (not yet paired) and its first pairing code. Runs inside the director's org transaction. */
export async function createDevice(tx: Tx, orgId: string, userId: string, input: { name: string; branchId: string | null }): Promise<{ id: string; code: string; expiresAt: Date }> {
  const [row] = await tx
    .insert(apiKeys)
    .values({
      organisationId: orgId,
      name: input.name,
      prefix: placeholderPrefix(),
      keyHash: unpairedHash(),
      scopes: kioskScopes(input.branchId),
      createdBy: userId,
      updatedBy: userId,
    })
    .returning({ id: apiKeys.id });
  const pair = await issuePairingCode(tx, orgId, row!.id);
  return { id: row!.id, ...pair };
}

/** New single-use pairing code for a device. Older unused codes for it stop working. */
export async function issuePairingCode(tx: Tx, orgId: string, keyId: string): Promise<{ code: string; expiresAt: Date }> {
  const code = generatePairingCode();
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS);
  await tx
    .update(otpChallenges)
    .set({ consumedAt: sql`now()` })
    .where(and(eq(otpChallenges.phone, `${PAIR_PREFIX}${keyId}`), eq(otpChallenges.purpose, 'kiosk'), isNull(otpChallenges.consumedAt)));
  await tx.insert(otpChallenges).values({ organisationId: orgId, phone: `${PAIR_PREFIX}${keyId}`, purpose: 'kiosk', codeHash: hashPairingCode(code), expiresAt });
  return { code, expiresAt };
}

export type PairResult = { ok: true; token: string; principal: KioskPrincipal } | { ok: false; error: string };

/**
 * Exchanges a pairing code for a device token. Owner connection: the org is not known until the code matches.
 * The device secret is rotated on every pairing, so a re-paired tablet locks out the previous one.
 */
export async function pairDevice(rawCode: string): Promise<PairResult> {
  const norm = normalisePairingCode(rawCode);
  if (!norm) return { ok: false, error: 'That code does not look right. It has 8 letters and numbers, like K7M4-Q2PX.' };
  const db = ownerDb();
  return db.transaction(async (tx) => {
    const [ch] = await tx
      .select({ id: otpChallenges.id, phone: otpChallenges.phone, orgId: otpChallenges.organisationId })
      .from(otpChallenges)
      .where(
        and(
          eq(otpChallenges.purpose, 'kiosk'),
          eq(otpChallenges.codeHash, hashPairingCode(norm)),
          like(otpChallenges.phone, `${PAIR_PREFIX}%`),
          isNull(otpChallenges.consumedAt),
          gt(otpChallenges.expiresAt, sql`now()`),
        ),
      )
      .limit(1)
      .for('update');
    if (!ch) return { ok: false as const, error: 'Code not found or expired. Ask a director for a new pairing code.' };
    const keyId = ch.phone.slice(PAIR_PREFIX.length);
    const [k] = await tx
      .select({ id: apiKeys.id, name: apiKeys.name, scopes: apiKeys.scopes, revokedAt: apiKeys.revokedAt })
      .from(apiKeys)
      .where(and(eq(apiKeys.id, keyId), eq(apiKeys.organisationId, ch.orgId), isNull(apiKeys.deletedAt)))
      .limit(1);
    if (!k || k.revokedAt || !isKioskScopes(k.scopes)) return { ok: false as const, error: 'This kiosk was removed. Ask a director to add it again.' };
    const t = generateKioskToken();
    await tx.update(apiKeys).set({ prefix: t.prefix, keyHash: t.hash, lastUsedAt: sql`now()`, updatedAt: sql`now()` }).where(eq(apiKeys.id, k.id));
    await tx.update(otpChallenges).set({ consumedAt: sql`now()` }).where(eq(otpChallenges.id, ch.id));
    return { ok: true as const, token: t.token, principal: { keyId: k.id, orgId: ch.orgId, branchId: branchFromScopes(k.scopes), name: k.name } };
  });
}

const lastTouched = new Map<string, number>();

/** Validates a raw kiosk token. Returns null for unknown, revoked, unpaired or non-kiosk keys. */
export async function authenticateKioskToken(raw: string | null | undefined): Promise<KioskPrincipal | null> {
  const parsed = parseKioskToken(raw);
  if (!parsed) return null;
  const [k] = await ownerDb()
    .select({ id: apiKeys.id, orgId: apiKeys.organisationId, name: apiKeys.name, hash: apiKeys.keyHash, scopes: apiKeys.scopes, revokedAt: apiKeys.revokedAt, expiresAt: apiKeys.expiresAt })
    .from(apiKeys)
    .where(and(eq(apiKeys.prefix, parsed.prefix), isNull(apiKeys.deletedAt)))
    .limit(1);
  if (!k || !verifyKioskSecret(parsed.secret, k.hash)) return null;
  if (k.revokedAt || (k.expiresAt && k.expiresAt.getTime() < Date.now()) || !isKioskScopes(k.scopes)) return null;
  const now = Date.now();
  if (now - (lastTouched.get(k.id) ?? 0) > 60_000) {
    lastTouched.set(k.id, now);
    void ownerDb().update(apiKeys).set({ lastUsedAt: sql`now()` }).where(eq(apiKeys.id, k.id)).catch(() => {});
  }
  return { keyId: k.id, orgId: k.orgId, branchId: branchFromScopes(k.scopes), name: k.name };
}

/** The paired kiosk for this request (from the httpOnly cookie), once per request. */
export const resolveKiosk = cache(async (): Promise<KioskPrincipal | null> => {
  const token = (await cookies()).get(KIOSK_COOKIE)?.value;
  return authenticateKioskToken(token);
});

export async function setKioskCookie(token: string): Promise<void> {
  (await cookies()).set(KIOSK_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 365 * 86_400,
  });
}

export async function clearKioskCookie(): Promise<void> {
  (await cookies()).delete(KIOSK_COOKIE);
}

export interface PublicBranch {
  id: string;
  orgId: string;
  name: string;
  code: string;
}

/** Branch by its public code (door QR, /kiosk/q/aw). Owner connection: public page, org from the site. */
export async function branchByCode(orgId: string, code: string): Promise<PublicBranch | null> {
  if (!/^[a-z0-9-]{1,20}$/i.test(code)) return null;
  const [b] = await ownerDb()
    .select({ id: branches.id, orgId: branches.organisationId, name: branches.name, code: branches.code })
    .from(branches)
    .where(and(eq(branches.organisationId, orgId), sql`lower(${branches.code}) = ${code.toLowerCase()}`, isNull(branches.deletedAt)))
    .limit(1);
  return b ?? null;
}

export async function branchById(orgId: string, id: string | null): Promise<PublicBranch | null> {
  if (!id) return null;
  const [b] = await ownerDb()
    .select({ id: branches.id, orgId: branches.organisationId, name: branches.name, code: branches.code })
    .from(branches)
    .where(and(eq(branches.organisationId, orgId), eq(branches.id, id), isNull(branches.deletedAt)))
    .limit(1);
  return b ?? null;
}
