// lead.ingest: safety net for inbound lead webhooks. The route processes each event inline right after it
// answers 200; this job runs 15 s later and picks up anything the inline path did not finish (process restart,
// transient DB error). processEvent() claims the event, so running both paths never creates two leads.
import type { Job } from 'pg-boss';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { processEvent } from '@/modules/lead-sources/ingest';

export async function leadIngest(jobs: Job<QueuePayloads['lead.ingest']>[]): Promise<void> {
  for (const job of jobs) {
    const eventId = typeof job.data.payload.eventId === 'string' ? job.data.payload.eventId : null;
    if (!eventId) continue;
    const r = await processEvent(job.data.orgId, eventId);
    if (r.status === 'failed') console.warn(`[lead.ingest] ${job.data.source} event ${eventId} failed: ${r.error}`);
  }
}
