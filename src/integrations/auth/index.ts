import 'server-only';
import { localAuth } from './local';
import type { AuthAdapter } from './types';

export type { AuthAdapter, IssuedSession, SessionMeta, SessionSummary, AuthResult, AuthFailure } from './types';

/** AUTH_ADAPTER=supabase will select the Supabase adapter once implemented (see ./supabase.ts). */
export function authAdapter(): AuthAdapter {
  return localAuth;
}
