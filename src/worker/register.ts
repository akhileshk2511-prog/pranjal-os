// Registers every implemented queue handler and cron schedule on a pg-boss instance.
import type { PgBoss } from 'pg-boss';
import { SCHEDULES, type QueueName } from '@/lib/jobs/queues';
import { notificationsDeliver, systemPing } from './handlers/system';

export async function registerHandlers(boss: PgBoss): Promise<QueueName[]> {
  const fast = { pollingIntervalSeconds: 2, notifyPollingIntervalSeconds: 30 } as const;
  await boss.work('system.ping', fast, systemPing);
  await boss.work('notifications.deliver', fast, notificationsDeliver);
  return ['system.ping', 'notifications.deliver'];
}

/** Cron schedules. Handlers for these queues arrive in later milestones; scheduling is opt-in until then. */
export async function registerSchedules(boss: PgBoss, enabled: QueueName[]): Promise<void> {
  for (const [name, s] of Object.entries(SCHEDULES)) {
    if (s && enabled.includes(name as QueueName)) await boss.schedule(name, s.cron, null, { tz: s.tz });
  }
}
