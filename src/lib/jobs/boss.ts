// pg-boss singleton. Uses the owner connection (DATABASE_URL) and its own schema `pgboss`.
import { PgBoss } from 'pg-boss';
import { QUEUE_NAMES } from './queues';

const g = globalThis as unknown as { __boss?: Promise<PgBoss> };

export interface BossOptions {
  /** Workers set this so job creation wakes them through LISTEN/NOTIFY (sub-second pickup). */
  listen?: boolean;
}

async function create(opts: BossOptions): Promise<PgBoss> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set. Copy .env.example to .env');
  const boss = new PgBoss({
    connectionString,
    schema: 'pgboss',
    application_name: opts.listen ? 'pranjal-worker' : 'pranjal-web',
    max: opts.listen ? 6 : 3,
    useListenNotify: opts.listen ?? false,
  });
  boss.on('error', (err: unknown) => console.error('[jobs] pg-boss error', err));
  await boss.start();
  const existing = new Set((await boss.getQueues()).map((q) => q.name));
  for (const name of QUEUE_NAMES) {
    if (!existing.has(name)) await boss.createQueue(name, { notify: true });
  }
  return boss;
}

/** Shared instance per process. The web process only sends; the worker process also works. */
export function getBoss(opts: BossOptions = {}): Promise<PgBoss> {
  g.__boss ??= create(opts).catch((err: unknown) => {
    g.__boss = undefined;
    throw err;
  });
  return g.__boss;
}

export async function stopBoss(): Promise<void> {
  if (!g.__boss) return;
  const boss = await g.__boss;
  g.__boss = undefined;
  await boss.stop({ graceful: true, timeout: 10_000 });
}
