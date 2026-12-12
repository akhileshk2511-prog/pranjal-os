// call.post: after a recording is stored, transcribe and analyse the call in the background.
import type { Job } from 'pg-boss';
import { withOrg } from '@/db/client';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { publishActivity } from '@/modules/timeline/write';
import { processCallTranscript } from './service';

export async function callPost(jobs: Job<QueuePayloads['call.post']>[]): Promise<void> {
  for (const job of jobs) {
    try {
      const r = await withOrg({ orgId: job.data.orgId, userId: null }, (tx) => processCallTranscript(tx, { orgId: job.data.orgId, callId: job.data.callId }));
      if (r?.activity) await publishActivity(job.data.orgId, r.activity).catch(() => {});
    } catch (err) {
      // An AI quota hit or a provider error must not fail the batch; the call can be analysed from its page later.
      console.error('[call.post] transcript failed', job.data.callId, err);
    }
  }
}
