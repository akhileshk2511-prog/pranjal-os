// Worker handlers for lead scoring: per-lead recompute (lead.score) and the nightly sweep (lead.score.nightly).
import type { Job } from 'pg-boss';
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { publish, topics } from '@/lib/realtime/server';
import { recomputeLeadScore } from '@/modules/scoring/queries';
import { LEAD_UPDATED_EVENT } from '@/modules/timeline/types';

export async function leadScore(jobs: Job<QueuePayloads['lead.score']>[]): Promise<void> {
  for (const job of jobs) {
    const { orgId, leadId } = job.data;
    const r = await withOrg({ orgId }, (tx) => recomputeLeadScore(tx, orgId, leadId));
    if (r?.changed) {
      await publish(topics.lead(leadId), LEAD_UPDATED_EVENT, { id: leadId, score: r.score, temperature: r.temperature });
      await publish(topics.orgLeads(orgId), LEAD_UPDATED_EVENT, { id: leadId, score: r.score, temperature: r.temperature });
    }
  }
}

/** Recency decays overnight, so every open lead is rescored once a day. */
export async function leadScoreNightly(): Promise<void> {
  const db = ownerDb();
  const rows = (await db.execute<{ organisation_id: string; id: string }>(
    sql`select organisation_id, id from leads where deleted_at is null and status in ('new','open')`,
  )) as unknown as { organisation_id: string; id: string }[];
  for (const r of rows) {
    await withOrg({ orgId: r.organisation_id }, (tx) => recomputeLeadScore(tx, r.organisation_id, r.id));
  }
}
