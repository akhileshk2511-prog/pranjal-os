// Registers every implemented queue handler and cron schedule on a pg-boss instance.
import type { PgBoss } from 'pg-boss';
import { SCHEDULES, type QueueName } from '@/lib/jobs/queues';
import { notificationsDeliver, systemPing } from './handlers/system';
import { mediaProcess } from './handlers/media';
import { matchListing, matchRequirement } from './handlers/matching';
import { importRun } from './handlers/imports';

export async function registerHandlers(boss: PgBoss): Promise<QueueName[]> {
  const fast = { pollingIntervalSeconds: 2, notifyPollingIntervalSeconds: 30 } as const;
  await boss.work('system.ping', fast, systemPing);
  await boss.work('notifications.deliver', fast, notificationsDeliver);
  await boss.work('media.process', { pollingIntervalSeconds: 2, batchSize: 2 }, mediaProcess);
  await boss.work('match.listing', { pollingIntervalSeconds: 2, batchSize: 5 }, matchListing);
  await boss.work('match.requirement', { pollingIntervalSeconds: 2, batchSize: 5 }, matchRequirement);
  await boss.work('import.run', fast, importRun);
  return ['system.ping', 'notifications.deliver', 'media.process', 'match.listing', 'match.requirement', 'import.run'];
}

/** Cron schedules. Handlers for these queues arrive in later milestones; scheduling is opt-in until then. */
export async function registerSchedules(boss: PgBoss, enabled: QueueName[]): Promise<void> {
  for (const [name, s] of Object.entries(SCHEDULES)) {
    if (s && enabled.includes(name as QueueName)) await boss.schedule(name, s.cron, null, { tz: s.tz });
  }
}
