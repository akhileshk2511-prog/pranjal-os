// Server-side session API. Contract: src/lib/auth/types.ts.
import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { authAdapter, type IssuedSession, type SessionMeta, type SessionSummary } from '@/integrations/auth';
import { SESSION_COOKIE } from './constants';
import type { Session } from './types';

export type { Session } from './types';
export { SESSION_COOKIE } from './constants';

/** Current session, resolved once per request. */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return authAdapter().resolveSession(token);
});

/** Session or redirect to /login (keeps the current path as ?next= when the proxy set x-pathname). */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (session) return session;
  const path = (await headers()).get('x-pathname');
  redirect(path ? `/login?next=${encodeURIComponent(path)}` : '/login');
}

export async function requestMeta(): Promise<SessionMeta> {
  const h = await headers();
  const fwd = h.get('x-forwarded-for');
  return { ip: fwd ? fwd.split(',')[0]!.trim() : (h.get('x-real-ip') ?? null), userAgent: h.get('user-agent') };
}

/** Writes the session cookie. Call only from Server Actions or Route Handlers. */
export async function setSessionCookie(issued: IssuedSession): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, issued.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: issued.expiresAt,
  });
}

export async function signIn(email: string, password: string) {
  const res = await authAdapter().signInWithPassword(email, password, await requestMeta());
  if (res.ok) await setSessionCookie(res.value);
  return res;
}

export async function signOut(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await authAdapter().revokeByToken(token);
  store.delete(SESSION_COOKIE);
}

/** Revoke one of the current user's sessions (remote sign-out from the device list). */
export async function revokeSession(sessionId: string): Promise<void> {
  const session = await requireSession();
  const mine = await authAdapter().listSessions(session.userId, session.orgId);
  if (!mine.some((s) => s.id === sessionId)) throw new Error('Session not found');
  await authAdapter().revokeSession(sessionId, session.orgId);
}

export async function listSessions(): Promise<SessionSummary[]> {
  const session = await requireSession();
  return authAdapter().listSessions(session.userId, session.orgId, session.sessionId);
}
