'use server';
// Portal sign in, switch and sign out. The organisation is the one this site serves (see modules/site/org.ts).
import { and, eq, isNull } from 'drizzle-orm';
import { headers } from 'next/headers';
import { withOrg } from '@/db/client';
import { auditLogs, portalUsers } from '@/db/schema';
import { siteOrgId } from '@/modules/site/org';
import { clearPortalCookie, getPortalSession, setPortalCookie } from './index';
import { requestPortalOtp, verifyPortalOtp, type OtpRequestResult } from './otp';
import { PORTAL_KINDS, portalHome, safePortalNext, type PortalKind } from './token';

async function meta(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  const fwd = h.get('x-forwarded-for');
  return { ip: fwd ? fwd.split(',')[0]!.trim() : (h.get('x-real-ip') ?? null), userAgent: h.get('user-agent') };
}

const validIp = (ip: string | null) => (ip && /^[0-9a-f.:]+$/i.test(ip) ? ip : null);

export async function requestPortalCode(phone: string): Promise<OtpRequestResult> {
  if (typeof phone !== 'string' || phone.length > 20) return { ok: false, error: 'Enter a 10 digit mobile number' };
  const { ip } = await meta();
  return requestPortalOtp(await siteOrgId(), phone, ip);
}

/** The portal a ?next= path belongs to, if any. */
function kindForPath(path: string | null): PortalKind[] | null {
  if (!path) return null;
  if (path.startsWith('/portal/owner')) return ['owner'];
  if (path.startsWith('/portal/partner')) return ['partner'];
  if (path.startsWith('/portal/tenant')) return ['tenant', 'buyer'];
  return null;
}

export async function verifyPortalCode(phone: string, code: string, next?: string | null): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  if (typeof phone !== 'string' || typeof code !== 'string' || phone.length > 20 || code.length > 10) return { ok: false, error: 'That code is not right or has expired' };
  const orgId = await siteOrgId();
  const res = await verifyPortalOtp(orgId, phone, code.trim());
  if (!res.ok) return res;
  const target = safePortalNext(next ?? null);
  const want = kindForPath(target);
  const pick = (want && res.choices.find((c) => want.includes(c.kind))) || res.choices[0]!;
  const m = await meta();
  await withOrg({ orgId }, async (tx) => {
    await tx.update(portalUsers).set({ lastLoginAt: new Date(), lastLoginIp: validIp(m.ip) }).where(eq(portalUsers.id, pick.id));
    await tx.insert(auditLogs).values({
      organisationId: orgId, actorType: 'portal_user', actorId: pick.id, action: 'login', entityType: 'portal_users', entityId: pick.id,
      summary: `Portal sign in (${pick.kind})`, ip: validIp(m.ip), userAgent: m.userAgent?.slice(0, 300) ?? null,
    });
  });
  await setPortalCookie({ portalUserId: pick.id, orgId, phone: res.phone });
  return { ok: true, to: target && want?.includes(pick.kind) ? target : portalHome(pick.kind) };
}

/** Switch to another portal this phone is entitled to (for example an owner who is also a tenant). */
export async function switchPortal(kind: PortalKind): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  if (!PORTAL_KINDS.includes(kind)) return { ok: false, error: 'Unknown portal' };
  const s = await getPortalSession();
  if (!s) return { ok: false, error: 'Please sign in again' };
  if (s.kind === kind) return { ok: true, to: portalHome(kind) };
  const [row] = await withOrg({ orgId: s.orgId }, (tx) =>
    tx
      .select({ id: portalUsers.id })
      .from(portalUsers)
      .where(and(eq(portalUsers.organisationId, s.orgId), eq(portalUsers.phone, s.phone), eq(portalUsers.kind, kind), eq(portalUsers.isActive, true), isNull(portalUsers.deletedAt)))
      .limit(1),
  );
  if (!row) return { ok: false, error: 'You do not have that portal' };
  await setPortalCookie({ portalUserId: row.id, orgId: s.orgId, phone: s.phone });
  return { ok: true, to: portalHome(kind) };
}

export async function signOutPortal(): Promise<void> {
  const s = await getPortalSession();
  if (s) {
    const m = await meta();
    await withOrg({ orgId: s.orgId }, (tx) =>
      tx.insert(auditLogs).values({
        organisationId: s.orgId, actorType: 'portal_user', actorId: s.portalUserId, action: 'logout', entityType: 'portal_users', entityId: s.portalUserId,
        summary: 'Portal sign out', ip: validIp(m.ip), userAgent: m.userAgent?.slice(0, 300) ?? null,
      }),
    );
  }
  await clearPortalCookie();
}
