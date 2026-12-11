// Sliding-window rate limiter for public forms. In-memory per server instance, which is enough for one
// region; swap for a Postgres or Redis counter when the site runs on more than one instance.
export interface RateRule {
  limit: number;
  windowMs: number;
}

export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private readonly rule: RateRule) {}

  /** Records a hit and returns true when it is within the limit. */
  take(key: string, now: number = Date.now()): boolean {
    const since = now - this.rule.windowMs;
    const list = (this.hits.get(key) ?? []).filter((t) => t > since);
    if (list.length >= this.rule.limit) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 10_000) this.sweep(now);
    return true;
  }

  private sweep(now: number): void {
    const since = now - this.rule.windowMs;
    for (const [k, v] of this.hits) if (!v.some((t) => t > since)) this.hits.delete(k);
  }
}

const g = globalThis as unknown as { __ppEnquiryLimits?: { ip: RateLimiter; phone: RateLimiter } };
/** 8 submissions per IP and 4 per phone in 10 minutes. */
export const enquiryLimits = (g.__ppEnquiryLimits ??= {
  ip: new RateLimiter({ limit: 8, windowMs: 10 * 60_000 }),
  phone: new RateLimiter({ limit: 4, windowMs: 10 * 60_000 }),
});
