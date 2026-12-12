// Tracking number allocation. Uses the telephony adapter's allocator when registered and LIVE_MODE=true, otherwise a mock
// pool of clearly fake Mumbai virtual numbers (+91 22 6900 XXXX).
import 'server-only';
import { randomInt } from 'node:crypto';
import { isNull } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { trackingNumbers } from '@/db/schema';

export interface AllocatedNumber {
  number: string;
  provider: 'mock' | (string & {});
}

export type NumberAllocator = (opts: { label: string; orgId: string }) => Promise<AllocatedNumber>;

let allocator: NumberAllocator | null = null;
/** The telephony adapter (M6) registers its allocateNumber here; without it the mock pool is used. */
export function registerNumberAllocator(fn: NumberAllocator | null): void {
  allocator = fn;
}

export function formatVirtualNumber(digits8: string): string {
  return `+91 22 ${digits8.slice(0, 4)} ${digits8.slice(4)}`;
}

/** Mock pool: +91 22 6900 0000 to +91 22 6900 9999, skipping numbers already taken (any org). */
async function mockAllocate(tx: Tx): Promise<AllocatedNumber> {
  const taken = new Set(
    (await tx.select({ n: trackingNumbers.number }).from(trackingNumbers).where(isNull(trackingNumbers.deletedAt))).map((r) => r.n.replace(/\D/g, '')),
  );
  for (let i = 0; i < 50; i++) {
    const d8 = `6900${String(randomInt(0, 10_000)).padStart(4, '0')}`;
    if (!taken.has(`9122${d8}`)) return { number: formatVirtualNumber(d8), provider: 'mock' };
  }
  throw new Error('No free mock numbers');
}

export async function allocateTrackingNumber(tx: Tx, orgId: string, label: string): Promise<AllocatedNumber> {
  if (process.env.LIVE_MODE !== 'true') return mockAllocate(tx);
  if (allocator) return allocator({ label, orgId });
  // Live mode: the configured telephony provider allocates, when it has keys. Otherwise stay on the mock pool.
  const { activeTelephony } = await import('@/integrations/telephony');
  const adapter = activeTelephony();
  if (adapter.live && adapter.key !== 'mock') return adapter.allocateNumber({ orgId, label });
  return mockAllocate(tx);
}
