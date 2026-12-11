import { describe, expect, it } from 'vitest';
import { recentTimings, recordTiming, timed } from '@/lib/perf/server';

describe('perf timings', () => {
  it('records and flags slow queries', async () => {
    const before = Date.now() - 1;
    recordTiming({ kind: 'query', label: 'slow.one', ms: 80 });
    await timed('query', 'fast.one', async () => 1);
    const rows = recentTimings(before);
    expect(rows.find((r) => r.label === 'slow.one')?.slow).toBe(true);
    expect(rows.find((r) => r.label === 'fast.one')?.slow).toBe(false);
  });
  it('records errors and rethrows', async () => {
    await expect(timed('action', 'boom', async () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(recentTimings().find((r) => r.label === 'boom')?.error).toBe('x');
  });
});
