// Server timing helper. Wrap DB queries, actions and adapters:
//   const rows = await timed('query', 'leads.list', () => withOrg(ctx, (tx) => ...))
// In development the last 200 entries are kept in memory and served to the perf panel via /api/dev/perf.
// Anything over 50 ms (query) or 300 ms (action) is flagged slow and logged.

export type TimingKind = 'query' | 'action' | 'adapter' | 'job' | 'route';

export interface TimingEntry {
  kind: TimingKind;
  label: string;
  ms: number;
  at: number;
  slow: boolean;
  error?: string;
}

const SLOW_MS: Record<TimingKind, number> = { query: 50, action: 300, adapter: 1000, job: 5000, route: 300 };
const MAX = 200;
const g = globalThis as unknown as { __perfLog?: TimingEntry[] };
const log: TimingEntry[] = (g.__perfLog ??= []);
const enabled = process.env.NODE_ENV !== 'production' || process.env.PERF_LOG === 'true';

export function recordTiming(entry: Omit<TimingEntry, 'slow' | 'at'> & { at?: number }): TimingEntry {
  const e: TimingEntry = { ...entry, at: entry.at ?? Date.now(), slow: entry.ms > SLOW_MS[entry.kind] };
  if (enabled) {
    log.push(e);
    if (log.length > MAX) log.splice(0, log.length - MAX);
    if (e.slow) console.warn(`[perf] slow ${e.kind} ${e.label}: ${e.ms.toFixed(1)} ms`);
  }
  return e;
}

export async function timed<T>(kind: TimingKind, label: string, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  try {
    const out = await fn();
    recordTiming({ kind, label, ms: performance.now() - t0 });
    return out;
  } catch (err) {
    recordTiming({ kind, label, ms: performance.now() - t0, error: (err as Error).message });
    throw err;
  }
}

export function recentTimings(since = 0): TimingEntry[] {
  return log.filter((e) => e.at > since);
}
