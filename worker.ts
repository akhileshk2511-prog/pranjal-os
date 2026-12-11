// Background worker: `pnpm worker` (started by `pnpm dev`). Runs pg-boss handlers.
import 'dotenv/config';
import { getBoss, stopBoss } from '@/lib/jobs/boss';
import { registerHandlers, registerSchedules } from '@/worker/register';

async function main(): Promise<void> {
  const boss = await getBoss({ listen: true });
  const queues = await registerHandlers(boss);
  await registerSchedules(boss, queues);
  console.log(`[worker] ready, handling: ${queues.join(', ')}`);

  let stopping = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] ${signal} received, finishing active jobs`);
    await stopBoss();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  console.error('[worker] failed to start', err);
  process.exit(1);
});
