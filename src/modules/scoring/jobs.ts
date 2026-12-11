// Queue a lead score recompute. De-duplicated per lead for 10 s so bursts of activity score once.
import 'server-only';
import { enqueue } from '@/lib/jobs';

export async function enqueueLeadScore(orgId: string, leadId: string): Promise<void> {
  await enqueue('lead.score', { orgId, leadId }, { singletonKey: `score:${leadId}`, singletonSeconds: 10, priority: 3 });
}
