// Cross-process check: enqueue system.ping and wait for the worker's toast on user:{id}.
// Needs `pnpm worker` running. Usage: pnpm tsx --conditions=react-server scripts/ping-roundtrip.ts
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { closeHub, ensureListening, subscribe } from '@/integrations/realtime/sse';
import { enqueue } from '@/lib/jobs';
import { stopBoss } from '@/lib/jobs/boss';

const userId = randomUUID();
await ensureListening();
const t0 = Date.now();
const got = new Promise<number>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('no toast within 5 s; is `pnpm worker` running?')), 5_000);
  subscribe([`user:${userId}`], (e) => {
    if (e.event === 'toast') {
      clearTimeout(timer);
      resolve(Date.now() - t0);
    }
  });
});
await enqueue('system.ping', { orgId: randomUUID(), userId, sentAt: t0 });
try {
  const ms = await got;
  console.log(`ping round trip: ${ms} ms ${ms < 2000 ? 'OK (under 2 s)' : 'SLOW'}`);
  process.exitCode = ms < 2000 ? 0 : 1;
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await stopBoss();
  await closeHub();
}
