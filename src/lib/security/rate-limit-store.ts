// Rate limit storage. Default: Postgres (UNLOGGED table rate_limits, one upsert per hit), so limits hold across
// server instances and restarts of a single instance do not reset an attacker's window. The count is a sliding
// window approximation: hits in the current fixed window plus the previous window weighted by how much of it
// still overlaps. RATE_LIMIT_STORE=memory keeps everything in process (unit tests, or when the DB is down).
import { sql } from 'drizzle-orm';

export interface RateResult {
  ok: boolean;
  limit: number;
  remaining: number;
  /** Seconds until a new hit would be allowed again (approximate for the Postgres store). */
  retryAfter: number;
}

// ---------- memory ----------
const g = globalThis as unknown as { __posRateBuckets?: Map<string, number[]>; __posRateWarned?: boolean };
const buckets = (g.__posRateBuckets ??= new Map<string, number[]>());
let lastSweep = 0;

function sweep(now: number, windowMs: number): void {
  if (now - lastSweep < 60_000 && buckets.size < 50_000) return;
  lastSweep = now;
  for (const [k, hits] of buckets) if (!hits.length || now - hits[hits.length - 1]! > windowMs) buckets.delete(k);
}

/** Exact sliding window in this process only. */
export function memoryHit(key: string, limit: number, windowMs: number, now: number = Date.now()): RateResult {
  sweep(now, windowMs);
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return { ok: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil((windowMs - (now - hits[0]!)) / 1000)) };
  }
  hits.push(now);
  buckets.set(key, hits);
  return { ok: true, limit, remaining: limit - hits.length, retryAfter: 0 };
}

// ---------- postgres ----------
/** Weighted count for the sliding window approximation. Exported for tests. */
export function slidingCount(current: number, previous: number, elapsedInWindow: number, windowMs: number): number {
  const overlap = Math.max(0, 1 - elapsedInWindow / windowMs);
  return current + Math.floor(previous * overlap);
}

async function pgHit(key: string, limit: number, windowMs: number, now: number): Promise<RateResult> {
  const { db } = await import('@/db/client');
  const bucket = Math.floor(now / windowMs);
  const elapsed = now - bucket * windowMs;
  const expires = new Date((bucket + 2) * windowMs);
  const rows = (await db.execute(sql`
    with cur as (
      insert into rate_limits (key, bucket, hits, expires_at) values (${key}, ${bucket}, 1, ${expires})
      on conflict (key, bucket) do update set hits = rate_limits.hits + 1
      returning hits
    )
    select (select hits from cur)::int as cur,
           coalesce((select hits from rate_limits where key = ${key} and bucket = ${bucket - 1}), 0)::int as prev`)) as unknown as { cur: number; prev: number }[];
  const r = rows[0] ?? { cur: 1, prev: 0 };
  const count = slidingCount(r.cur, r.prev, elapsed, windowMs);
  if (count > limit) return { ok: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil((windowMs - elapsed) / 1000)) };
  return { ok: true, limit, remaining: Math.max(0, limit - count), retryAfter: 0 };
}

const memoryStore = (): boolean => process.env.RATE_LIMIT_STORE === 'memory';

/** Records one hit for `key` and says whether it is within `limit` per `windowMs`. */
export async function hit(key: string, limit: number, windowMs: number, now: number = Date.now()): Promise<RateResult> {
  if (memoryStore()) return memoryHit(key, limit, windowMs, now);
  try {
    return await pgHit(key, limit, windowMs, now);
  } catch (e) {
    // Fail over to the process store rather than letting a DB hiccup open or close every public form.
    if (!g.__posRateWarned) {
      g.__posRateWarned = true;
      console.warn('[rate-limit] Postgres store failed, using memory:', (e as Error).message);
    }
    return memoryHit(key, limit, windowMs, now);
  }
}

/** Clears every limit (tests and admin unblock). */
export async function resetAll(): Promise<void> {
  buckets.clear();
  if (memoryStore()) return;
  try {
    const { db } = await import('@/db/client');
    await db.execute(sql`delete from rate_limits`);
  } catch {
    /* memory only */
  }
}

/** Deletes expired windows. Called from the minute tick. */
export async function purgeExpired(): Promise<number> {
  if (memoryStore()) return 0;
  const { db } = await import('@/db/client');
  const rows = (await db.execute(sql`with d as (delete from rate_limits where expires_at < now() returning 1) select count(*)::int as n from d`)) as unknown as { n: number }[];
  return rows[0]?.n ?? 0;
}

/** Says whether `key` is already over `limit` without recording a hit (for "count failures only" limits). */
export async function peek(key: string, limit: number, windowMs: number, now: number = Date.now()): Promise<RateResult> {
  const bucket = Math.floor(now / windowMs);
  const elapsed = now - bucket * windowMs;
  let cur = 0;
  let prev = 0;
  if (memoryStore()) {
    cur = (buckets.get(key) ?? []).filter((t) => now - t < windowMs).length;
  } else {
    try {
      const { db } = await import('@/db/client');
      const rows = (await db.execute(sql`
        select coalesce(sum(hits) filter (where bucket = ${bucket}), 0)::int as cur, coalesce(sum(hits) filter (where bucket = ${bucket - 1}), 0)::int as prev
        from rate_limits where key = ${key} and bucket >= ${bucket - 1}`)) as unknown as { cur: number; prev: number }[];
      cur = rows[0]?.cur ?? 0;
      prev = rows[0]?.prev ?? 0;
    } catch {
      cur = (buckets.get(key) ?? []).filter((t) => now - t < windowMs).length;
    }
  }
  const count = memoryStore() ? cur : slidingCount(cur, prev, elapsed, windowMs);
  if (count >= limit) return { ok: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil((windowMs - elapsed) / 1000)) };
  return { ok: true, limit, remaining: limit - count, retryAfter: 0 };
}
