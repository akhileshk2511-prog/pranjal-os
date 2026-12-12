// telephony.event (mock lifecycle and webhook fan-in), call.insta and queue.scrub.
import type { Job } from 'pg-boss';
import { withOrg } from '@/db/client';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { scrubQueue } from '@/modules/call-queues/engine';
import { runInstaCall } from '@/modules/calls/insta';
import { CallNotReadyError, processTelephonyEvent } from '@/modules/calls/processor';
import { enqueue } from '@/lib/jobs';

const MAX_ATTEMPTS = 6;

/**
 * Batch handler that never throws: one bad event must not fail (and re-run) the whole batch. An event that beat
 * its call row, or failed for another reason, is re-queued on its own with a short delay.
 */
export async function telephonyEvent(jobs: Job<QueuePayloads['telephony.event']>[]): Promise<void> {
  for (const job of jobs) {
    try {
      await processTelephonyEvent(job.data.event);
    } catch (err) {
      const attempt = (job.data.attempt ?? 0) + 1;
      if (!(err instanceof CallNotReadyError)) console.error('[telephony] event failed', job.data.event.type, job.data.event.providerCallId, err);
      if (attempt < MAX_ATTEMPTS) await enqueue('telephony.event', { event: job.data.event, attempt }, { startAfter: attempt, retryLimit: 0 });
    }
  }
}

export async function callInsta(jobs: Job<QueuePayloads['call.insta']>[]): Promise<void> {
  for (const job of jobs) await runInstaCall(job.data);
}

export async function queueScrub(jobs: Job<QueuePayloads['queue.scrub']>[]): Promise<void> {
  for (const job of jobs) {
    await withOrg({ orgId: job.data.orgId }, (tx) => scrubQueue(tx, job.data.queueId));
  }
}

