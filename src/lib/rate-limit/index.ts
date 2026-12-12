// In-memory sliding window rate limiter (per server process). Fine for one Node server; swap for a shared
// store (Postgres or Redis) when the API runs on more than one instance.

export interface RateResult {
  ok: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the oldest hit leaves the window. */
  retryAfter: number;
}

// Shared across route bundles in one process (dev builds each route separately).
const g = globalThis as unknown as { __posRateBuckets?: Map<string, number[]> };
const buckets = (g.__posRateBuckets ??= new Map<string, number[]>());
let lastSweep = 0;

function sweep(now: number, windowMs: number): void {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [k, hits] of buckets) {
    if (!hits.length || now - hits[hits.length - 1]! > windowMs) buckets.delete(k);
  }
}

export function rateLimit(key: string, limit: number, windowMs: number, now: number = Date.now()): RateResult {
  sweep(now, windowMs);
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - hits[0]!)) / 1000));
    return { ok: false, limit, remaining: 0, retryAfter };
  }
  hits.push(now);
  buckets.set(key, hits);
  return { ok: true, limit, remaining: limit - hits.length, retryAfter: 0 };
}

/** Test helper. */
export function resetRateLimits(): void {
  buckets.clear();
}
