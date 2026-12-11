import type { Job } from 'pg-boss';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { toastUser } from '@/lib/realtime/server';

export async function systemPing(jobs: Job<QueuePayloads['system.ping']>[]): Promise<void> {
  for (const job of jobs) {
    const lag = Date.now() - job.data.sentAt;
    await toastUser(job.data.userId, {
      title: 'Worker is running',
      description: `Background job round trip took ${lag} ms`,
      tone: 'success',
    });
  }
}

export async function notificationsDeliver(jobs: Job<QueuePayloads['notifications.deliver']>[]): Promise<void> {
  for (const job of jobs) {
    await toastUser(job.data.userId, job.data.toast);
  }
}
