import type { Session } from '@/lib/auth/types';

/** Integrations Playground: directors and super admins, in development (or with PLAYGROUND_ENABLED=true). */
export function playgroundAllowed(s: Pick<Session, 'roleKey' | 'isSuperAdmin'>): boolean {
  const envOk = process.env.NODE_ENV !== 'production' || process.env.PLAYGROUND_ENABLED === 'true';
  return envOk && (s.roleKey === 'director' || s.isSuperAdmin);
}
