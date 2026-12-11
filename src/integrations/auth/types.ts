// Auth adapter contract. Local (DB sessions) is the default; a Supabase Auth adapter can implement the same interface.
import type { Session } from '@/lib/auth/types';

export interface SessionMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export interface IssuedSession {
  /** Raw token for the cookie. Never stored. */
  token: string;
  sessionId: string;
  expiresAt: Date;
}

export interface SessionSummary {
  id: string;
  device: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  lastActiveAt: Date;
  expiresAt: Date | null;
  current: boolean;
}

export type AuthFailure = 'invalid_credentials' | 'inactive' | 'expired' | 'not_found' | 'too_many_attempts';
export type AuthResult<T> = { ok: true; value: T } | { ok: false; reason: AuthFailure };

export interface AuthAdapter {
  readonly name: 'local' | 'supabase';
  signInWithPassword(email: string, password: string, meta: SessionMeta): Promise<AuthResult<IssuedSession>>;
  /** Creates a one-time magic link token. In mock mode the link is returned instead of emailed. */
  createMagicLink(email: string): Promise<AuthResult<{ token: string }>>;
  consumeMagicLink(token: string, meta: SessionMeta): Promise<AuthResult<IssuedSession>>;
  /** Starts a staff phone OTP. devCode is returned only outside production. */
  startPhoneOtp(phone: string): Promise<AuthResult<{ devCode?: string }>>;
  verifyPhoneOtp(phone: string, code: string, meta: SessionMeta): Promise<AuthResult<IssuedSession>>;
  /** Dev only: issue a session for a seeded demo user without a password. */
  devSignIn(email: string, meta: SessionMeta): Promise<AuthResult<IssuedSession>>;
  resolveSession(token: string): Promise<Session | null>;
  revokeSession(sessionId: string, orgId: string): Promise<void>;
  revokeByToken(token: string): Promise<void>;
  listSessions(userId: string, orgId: string, currentSessionId?: string): Promise<SessionSummary[]>;
}
