// Needs Postgres at DATABASE_URL. Runs the worker handlers in-process and checks the
// enqueue -> worker -> NOTIFY -> subscriber path completes under 2 s.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeHub, ensureListening, subscribe } from '@/integrations/realtime/sse';
import { enqueue } from '@/lib/jobs';
import { getBoss, stopBoss } from '@/lib/jobs/boss';
import { registerHandlers } from '@/worker/register';

vi.mock('server-only', () => ({}));

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('jobs + realtime round trip', () => {
  beforeAll(async () => {
    const boss = await getBoss({ listen: true });
    await registerHandlers(boss);
    await ensureListening();
  });
  afterAll(async () => {
    await stopBoss();
    await closeHub();
  });

  it('delivers the worker toast to the user topic in under 2 s', async () => {
    const userId = randomUUID();
    const t0 = Date.now();
    const arrived = new Promise<{ ms: number; title: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 5_000);
      subscribe([`user:${userId}`], (e) => {
        if (e.event === 'toast') {
          clearTimeout(timer);
          resolve({ ms: Date.now() - t0, title: (e.data as { title: string }).title });
        }
      });
    });
    const id = await enqueue('system.ping', { orgId: randomUUID(), userId, sentAt: t0 });
    expect(id).toBeTruthy();
    const { ms, title } = await arrived;
    expect(title).toBe('Worker is running');
    expect(ms).toBeLessThan(2000);
  });

  it('de-duplicates jobs by singletonKey', async () => {
    const key = `k-${randomUUID()}`;
    const payload = { orgId: randomUUID(), userId: randomUUID(), toast: { title: 'x' } };
    const a = await enqueue('notifications.deliver', payload, { singletonKey: key, startAfter: 60 });
    const b = await enqueue('notifications.deliver', payload, { singletonKey: key, startAfter: 60 });
    expect(a).toBeTruthy();
    expect(b).toBeNull();
  });
});
