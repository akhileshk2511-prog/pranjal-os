// Portal session API for owner, tenant/buyer and partner portals. Server only.
//   const s = await requirePortalSession('owner');            // or ['tenant', 'buyer'], or no argument for any kind
//   const rows = await withPortal(s, (tx) => tx.select()...);  // org-scoped by RLS; filter by s.contactId yourself
// Every portal query must be limited to rows that belong to s.contactId (or s.partnerId). RLS only scopes the org.
import 'server-only';
import { cookies, headers } from 'next/headers';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { contacts, organisations, portalUsers } from '@/db/schema';
import { PORTAL_COOKIE, PORTAL_KINDS, portalHome, signPortalToken, verifyPortalToken, type PortalKind } from './token';

export { PORTAL_COOKIE, PORTAL_KINDS, portalHome, type PortalKind } from './token';

export interface PortalSession {
  portalUserId: string;
  orgId: string;
  orgName: string;
  kind: PortalKind;
  contactId: string;
  partnerId: string | null;
  phone: string;
  name: string;
  firstName: string;
  /** Other portals this phone can switch to (same sign in). */
  otherKinds: { id: string; kind: PortalKind }[];
}

/** Current portal session, resolved once per request. Null when signed out, expired or deactivated. */
export const getPortalSession = cache(async (): Promise<PortalSession | null> => {
  const value = (await cookies()).get(PORTAL_COOKIE)?.value;
  if (!value) return null;
  await connection(); // the expiry check reads the clock: request time only
  const token = verifyPortalToken(value);
  if (!token) return null;
  return withOrg({ orgId: token.o }, async (tx) => {
    const [row] = await tx
      .select({
        id: portalUsers.id, kind: portalUsers.kind, contactId: portalUsers.contactId, partnerId: portalUsers.partnerId, phone: portalUsers.phone,
        name: contacts.fullName, firstName: contacts.firstName, orgName: organisations.name,
      })
      .from(portalUsers)
      .innerJoin(contacts, eq(contacts.id, portalUsers.contactId))
      .innerJoin(organisations, eq(organisations.id, portalUsers.organisationId))
      .where(and(eq(portalUsers.id, token.u), eq(portalUsers.organisationId, token.o), eq(portalUsers.phone, token.p), eq(portalUsers.isActive, true), isNull(portalUsers.deletedAt)))
      .limit(1);
    if (!row) return null;
    const others = await tx
      .select({ id: portalUsers.id, kind: portalUsers.kind })
      .from(portalUsers)
      .where(and(eq(portalUsers.organisationId, token.o), eq(portalUsers.phone, token.p), eq(portalUsers.isActive, true), isNull(portalUsers.deletedAt)));
    return {
      portalUserId: row.id,
      orgId: token.o,
      orgName: row.orgName,
      kind: row.kind,
      contactId: row.contactId,
      partnerId: row.partnerId,
      phone: row.phone,
      name: row.name,
      firstName: row.firstName ?? row.name.split(' ')[0] ?? row.name,
      otherKinds: others.filter((o) => o.id !== row.id).sort((a, b) => PORTAL_KINDS.indexOf(a.kind) - PORTAL_KINDS.indexOf(b.kind)),
    };
  });
});

/**
 * Session of the given kind(s), or a redirect: to /portal/login when signed out, to the portal's home when the
 * person is signed in to another kind of portal.
 */
export async function requirePortalSession(kind?: PortalKind | readonly PortalKind[]): Promise<PortalSession> {
  const s = await getPortalSession();
  if (!s) {
    const path = (await headers()).get('x-pathname');
    redirect(path && path.startsWith('/portal/') ? `/portal/login?next=${encodeURIComponent(path)}` : '/portal/login');
  }
  const allowed = kind === undefined ? null : typeof kind === 'string' ? [kind] : kind;
  if (allowed && !allowed.includes(s.kind)) {
    const other = s.otherKinds.find((o) => allowed.includes(o.kind));
    // Signed in as another kind but entitled to this one: the switch action sets it; meanwhile go home.
    redirect(other ? `/portal?switch=${other.kind}` : portalHome(s.kind));
  }
  return s;
}

/** Org-scoped transaction for portal reads and writes. Always filter by session.contactId inside. */
export function withPortal<T>(s: Pick<PortalSession, 'orgId'>, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withOrg({ orgId: s.orgId }, fn);
}

/** Writes the portal cookie. Call only from Server Actions or Route Handlers. */
export async function setPortalCookie(p: { portalUserId: string; orgId: string; phone: string }): Promise<void> {
  const t = signPortalToken({ u: p.portalUserId, o: p.orgId, p: p.phone });
  (await cookies()).set(PORTAL_COOKIE, t.value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: t.expiresAt,
  });
}

export async function clearPortalCookie(): Promise<void> {
  (await cookies()).delete(PORTAL_COOKIE);
}
