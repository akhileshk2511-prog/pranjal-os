// lead.route: (re)route a lead through the routing engine, e.g. an orphan lead once someone becomes available.
import type { Job } from 'pg-boss';
import { eq } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { leads } from '@/db/schema';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { decideForLead, reassignLead } from '@/modules/routing/engine';
import { saveState } from '@/modules/routing/queries';

export async function leadRoute(jobs: Job<QueuePayloads['lead.route']>[]): Promise<void> {
  for (const job of jobs) await routeLead(job.data.orgId, job.data.leadId);
}

export async function routeLead(orgId: string, leadId: string): Promise<string | null> {
  return withOrg({ orgId }, async (tx) => {
    const [lead] = await tx.select({ ownerUserId: leads.ownerUserId, status: leads.status }).from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!lead || !['new', 'open'].includes(lead.status)) return null;
    const r = await decideForLead(tx, orgId, leadId, { previousOwnerId: lead.ownerUserId });
    if (!r?.decision.userId || r.decision.userId === lead.ownerUserId) return lead.ownerUserId;
    if (r.decision.ruleId && r.decision.nextState) await saveState(tx, orgId, r.decision.ruleId, r.decision.nextState);
    await reassignLead(tx, {
      orgId,
      leadId,
      toUserId: r.decision.userId,
      reason: 'rule',
      note: r.decision.explanation.at(-1),
      ruleId: r.decision.ruleId,
      restartSla: r.slaDue && r.decision.slaMinutes ? { minutes: r.decision.slaMinutes, due: r.slaDue } : null,
    });
    return r.decision.userId;
  });
}
