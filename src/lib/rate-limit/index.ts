// Shared rate limiter for public endpoints and the API. Backed by Postgres by default, so limits hold across
// instances (see src/lib/security/rate-limit-store.ts). Always await the result.
import { hit, resetAll, type RateResult } from '@/lib/security/rate-limit-store';

export type { RateResult };

export function rateLimit(key: string, limit: number, windowMs: number, now: number = Date.now()): Promise<RateResult> {
  return hit(key, limit, windowMs, now);
}

/** Test helper: clears every window. */
export function resetRateLimits(): Promise<void> {
  return resetAll();
}
