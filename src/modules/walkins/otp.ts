// Optional phone OTP for the door QR form (WALKIN_QR_OTP=on). Mock delivery: with LIVE_MODE off nothing is sent;
// the code is logged on the server and, outside production, returned so the form can show it for testing.
import 'server-only';
import { randomInt } from 'node:crypto';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { otpChallenges } from '@/db/schema';
import { hashSecret } from '@/modules/api-keys/service';
import { toE164 } from '@/modules/leads/capture-schema';
import { devToolsEnabled } from '@/lib/dev-tools';

export const OTP_TTL_MS = 5 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;

export function qrOtpEnabled(): boolean {
  return process.env.WALKIN_QR_OTP === 'on';
}

const hashCode = (phone: string, code: string) => hashSecret(`walkin-otp:${phone}:${code}`);

export async function requestVisitorOtp(orgId: string, phone: string): Promise<{ ok: boolean; devCode?: string }> {
  const e164 = toE164(phone);
  if (!e164) return { ok: false };
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await withOrg({ orgId }, (tx) =>
    tx.insert(otpChallenges).values({ organisationId: orgId, phone: e164, purpose: 'kiosk', codeHash: hashCode(e164, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) }),
  );
  const live = process.env.LIVE_MODE === 'true';
  if (!live) console.info(`[walkins] mock OTP for ${e164.slice(0, 5)}*****: ${code}`);
  return { ok: true, ...(!live && devToolsEnabled() ? { devCode: code } : {}) };
}

export async function verifyVisitorOtp(orgId: string, phone: string, code: string): Promise<boolean> {
  const e164 = toE164(phone);
  if (!e164 || !/^\d{6}$/.test(code)) return false;
  return withOrg({ orgId }, async (tx) => {
    const [ch] = await tx
      .select({ id: otpChallenges.id, codeHash: otpChallenges.codeHash, attempts: otpChallenges.attempts })
      .from(otpChallenges)
      .where(and(eq(otpChallenges.phone, e164), eq(otpChallenges.purpose, 'kiosk'), isNull(otpChallenges.consumedAt), gt(otpChallenges.expiresAt, sql`now()`)))
      .orderBy(desc(otpChallenges.createdAt))
      .limit(1);
    if (!ch || ch.attempts >= OTP_MAX_ATTEMPTS) return false;
    const ok = ch.codeHash === hashCode(e164, code);
    await tx
      .update(otpChallenges)
      .set(ok ? { consumedAt: sql`now()` } : { attempts: sql`${otpChallenges.attempts} + 1` })
      .where(eq(otpChallenges.id, ch.id));
    return ok;
  });
}
