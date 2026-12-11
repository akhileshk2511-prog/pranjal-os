import type { Job } from 'pg-boss';
import type { QueuePayloads } from '@/lib/jobs/queues';

export async function mediaProcess(jobs: Job<QueuePayloads['media.process']>[]): Promise<void> {
  // Loaded on first job so registering handlers stays light (sharp and the DB client load only when needed).
  const { processListingMedia } = await import('@/modules/listings/media-pipeline');
  for (const job of jobs) {
    await processListingMedia(job.data.orgId, job.data.mediaId);
  }
}
