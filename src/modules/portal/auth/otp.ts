// Portal sign in by phone OTP (server only).
//   requestPortalOtp(orgId, phone, ip): rate limited per phone and per IP. Finds or creates the portal users for that
//   phone (owner, tenant, buyer, partner, from what the CRM already knows), stores a hashed 6 digit code and sends it
//   through the SMS adapter (mock unless LIVE_MODE=true and keys). Unknown numbers get the same answer as known ones,
//   so the form never reveals who is a client. Outside production the mock code is returned so the form can show it.
//   verifyPortalOtp(orgId, phone, code): 5 attempts, 5 minute expiry, single use. Returns the portal users to choose from.
import 'server-only';
import { randomInt } from 'node:crypto';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { otpChallenges, portalUsers } from '@/db/schema';
import { smsAdapter } from '@/integrations/sms';
import { rateLimit } from '@/lib/rate-limit';
import { hashSecret } from '@/modules/api-keys/service';
import { toE164 } from '@/modules/leads/capture-schema';
import { PORTAL_KINDS, type PortalKind } from './token';
import { devToolsEnabled } from '@/lib/dev-tools';

export const PORTAL_OTP_TTL_MS = 5 * 60_000;
export const PORTAL_OTP_MAX_ATTEMPTS = 5;
/** Per phone: 3 codes in 10 minutes. Per IP: 10 codes in 10 minutes (200 outside production, where every test run comes from loopback). */
export const OTP_LIMITS = { phone: { n: 3, ms: 10 * 60_000 }, ip: { n: 10, ms: 10 * 60_000 } } as const;

const hashCode = (orgId: string, phone: string, code: string) => hashSecret(`portal-otp:${orgId}:${phone}:${code}`);

export type OtpRequestResult =
  | { ok: true; devCode?: string }
  | { ok: false; error: string; retryAfter?: number };

export interface PortalChoice {
  id: string;
  kind: PortalKind;
}

/**
 * Creates the portal users this phone is entitled to, from CRM facts. Idempotent.
 * owner: owns a property. tenant: licensee or occupant on a lease. buyer: applicant on a booking. partner: portal enabled.
 */
export async function provisionPortalUsers(tx: Tx, orgId: string, phone: string): Promise<void> {
  await tx.execute(sql`
    insert into portal_users (organisation_id, kind, contact_id, partner_id, phone)
    select distinct on (k.kind) ${orgId}::uuid, k.kind::portal_kind, k.contact_id, k.partner_id, ${phone}
    from (
      select 'owner' as kind, c.id as contact_id, null::uuid as partner_id, c.created_at from contacts c
        where c.deleted_at is null and (c.primary_phone = ${phone} or c.whatsapp_phone = ${phone})
          and exists (select 1 from property_owners po where po.contact_id = c.id and po.deleted_at is null)
      union all
      select 'tenant', c.id, null, c.created_at from contacts c
        where c.deleted_at is null and (c.primary_phone = ${phone} or c.whatsapp_phone = ${phone})
          and exists (select 1 from lease_parties lp where lp.contact_id = c.id and lp.deleted_at is null and lp.role in ('licensee', 'occupant'))
      union all
      select 'buyer', c.id, null, c.created_at from contacts c
        where c.deleted_at is null and (c.primary_phone = ${phone} or c.whatsapp_phone = ${phone})
          and exists (select 1 from booking_applicants ba where ba.contact_id = c.id and ba.deleted_at is null)
      union all
      select 'partner', c.id, p.id, c.created_at from contacts c join partners p on p.contact_id = c.id and p.deleted_at is null and p.portal_enabled
        where c.deleted_at is null and (c.primary_phone = ${phone} or c.whatsapp_phone = ${phone})
    ) k
    where not exists (select 1 from portal_users pu where pu.organisation_id = ${orgId}::uuid and pu.phone = ${phone} and pu.kind = k.kind::portal_kind and pu.deleted_at is null)
    order by k.kind, k.created_at
  `);
}

async function activeChoices(tx: Tx, orgId: string, phone: string): Promise<PortalChoice[]> {
  const rows = await tx
    .select({ id: portalUsers.id, kind: portalUsers.kind })
    .from(portalUsers)
    .where(and(eq(portalUsers.organisationId, orgId), eq(portalUsers.phone, phone), eq(portalUsers.isActive, true), isNull(portalUsers.deletedAt)));
  return rows.sort((a, b) => PORTAL_KINDS.indexOf(a.kind) - PORTAL_KINDS.indexOf(b.kind));
}

export async function requestPortalOtp(orgId: string, rawPhone: string, ip: string | null, now = Date.now()): Promise<OtpRequestResult> {
  const phone = toE164(rawPhone);
  if (!phone) return { ok: false, error: 'Enter a 10 digit mobile number' };
  const byPhone = await rateLimit(`portal-otp:phone:${phone}`, OTP_LIMITS.phone.n, OTP_LIMITS.phone.ms, now);
  if (!byPhone.ok) return { ok: false, error: `Too many codes for this number. Try again in ${Math.ceil(byPhone.retryAfter / 60)} min`, retryAfter: byPhone.retryAfter };
  if (ip) {
    const ipLimit = devToolsEnabled() ? 200 : OTP_LIMITS.ip.n;
    const byIp = await rateLimit(`portal-otp:ip:${ip}`, ipLimit, OTP_LIMITS.ip.ms, now);
    if (!byIp.ok) return { ok: false, error: `Too many attempts. Try again in ${Math.ceil(byIp.retryAfter / 60)} min`, retryAfter: byIp.retryAfter };
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const known = await withOrg({ orgId }, async (tx) => {
    await provisionPortalUsers(tx, orgId, phone);
    const choices = await activeChoices(tx, orgId, phone);
    if (!choices.length) return false;
    await tx.insert(otpChallenges).values({ organisationId: orgId, phone, purpose: 'portal_login', codeHash: hashCode(orgId, phone, code), expiresAt: new Date(now + PORTAL_OTP_TTL_MS) });
    return true;
  });
  // Unknown numbers: same answer, nothing sent.
  if (!known) return { ok: true };
  const sms = smsAdapter();
  await sms
    .send({
      to: phone,
      body: `${code} is your sign in code for the client portal. It expires in 5 minutes. Do not share it with anyone.`,
      senderId: process.env.PORTAL_OTP_SENDER_ID ?? 'PRNJAL',
      dltTemplateId: process.env.PORTAL_OTP_DLT_TEMPLATE_ID ?? 'mock-portal-otp',
      kind: 'transactional',
    })
    .catch(() => null);
  const showCode = !sms.live && devToolsEnabled();
  return { ok: true, ...(showCode ? { devCode: code } : {}) };
}

export type OtpVerifyResult = { ok: true; phone: string; choices: PortalChoice[] } | { ok: false; error: string };

export async function verifyPortalOtp(orgId: string, rawPhone: string, code: string): Promise<OtpVerifyResult> {
  const phone = toE164(rawPhone);
  const bad: OtpVerifyResult = { ok: false, error: 'That code is not right or has expired' };
  if (!phone || !/^\d{6}$/.test(code)) return bad;
  return withOrg({ orgId }, async (tx) => {
    const [ch] = await tx
      .select({ id: otpChallenges.id, codeHash: otpChallenges.codeHash, attempts: otpChallenges.attempts })
      .from(otpChallenges)
      .where(and(eq(otpChallenges.phone, phone), eq(otpChallenges.purpose, 'portal_login'), isNull(otpChallenges.consumedAt), gt(otpChallenges.expiresAt, sql`now()`)))
      .orderBy(desc(otpChallenges.createdAt))
      .limit(1);
    if (!ch) return bad;
    if (ch.attempts >= PORTAL_OTP_MAX_ATTEMPTS) return { ok: false, error: 'Too many wrong codes. Ask for a new one' };
    const ok = ch.codeHash === hashCode(orgId, phone, code);
    await tx
      .update(otpChallenges)
      .set(ok ? { consumedAt: sql`now()` } : { attempts: sql`${otpChallenges.attempts} + 1` })
      .where(eq(otpChallenges.id, ch.id));
    if (!ok) return bad;
    const choices = await activeChoices(tx, orgId, phone);
    if (!choices.length) return bad;
    return { ok: true, phone, choices };
  });
}
