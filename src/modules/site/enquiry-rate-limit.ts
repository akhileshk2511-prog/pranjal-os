// Rate limiter for public forms, on the shared store (Postgres by default; see src/lib/security/rate-limit-store.ts).
import { hit } from '@/lib/security/rate-limit-store';

export interface RateRule {
  limit: number;
  windowMs: number;
  /** Namespace for keys, so two limiters never share a counter. */
  name: string;
}

export class RateLimiter {
  constructor(private readonly rule: RateRule) {}

  /** Records a hit and resolves true when it is within the limit. */
  async take(key: string, now: number = Date.now()): Promise<boolean> {
    return (await hit(`${this.rule.name}:${key}`, this.rule.limit, this.rule.windowMs, now)).ok;
  }
}

const g = globalThis as unknown as { __ppEnquiryLimits?: { ip: RateLimiter; phone: RateLimiter } };
/** 8 submissions per IP and 4 per phone in 10 minutes. */
export const enquiryLimits = (g.__ppEnquiryLimits ??= {
  ip: new RateLimiter({ name: 'enquiry-ip', limit: 8, windowMs: 10 * 60_000 }),
  phone: new RateLimiter({ name: 'enquiry-phone', limit: 4, windowMs: 10 * 60_000 }),
});
