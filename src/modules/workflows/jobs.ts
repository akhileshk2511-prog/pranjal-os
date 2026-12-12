// Worker side of workflows: 'workflow.run' wakes one run; workflowTick (every minute, from reminder.tick) is the
// backstop for runs whose wake-up job was lost, and keeps saved segments fresh.
import type { Job } from 'pg-boss';
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { recomputeSegment } from '@/modules/segments/service';
import { advanceRun } from './runner';

export async function workflowRunJob(jobs: Job<QueuePayloads['workflow.run']>[]): Promise<void> {
  for (const j of jobs) await advanceRun(j.data.orgId, j.data.workflowRunId);
}

export async function workflowTick(now: Date = new Date()): Promise<{ advanced: number; segments: number }> {
  const db = ownerDb();
  const due = (await db.execute<{ id: string; organisation_id: string }>(sql`
    select r.id, r.organisation_id from workflow_runs r
    where r.status in ('running', 'waiting') and r.deleted_at is null and r.next_wake_at <= ${now.toISOString()}::timestamptz - interval '5 seconds'
    order by r.next_wake_at limit 200`)) as unknown as { id: string; organisation_id: string }[];
  for (const r of due) await advanceRun(r.organisation_id, r.id, now);
  // Saved dynamic segments older than 15 minutes, a few per tick.
  const stale = (await db.execute<{ id: string; organisation_id: string }>(sql`
    select id, organisation_id from segments
    where deleted_at is null and is_dynamic and jsonb_typeof(definition->'rules') = 'array'
      and (last_computed_at is null or last_computed_at < now() - interval '15 minutes')
    order by last_computed_at nulls first limit 10`)) as unknown as { id: string; organisation_id: string }[];
  for (const s of stale) await withOrg({ orgId: s.organisation_id }, (tx) => recomputeSegment(tx, s.id));
  return { advanced: due.length, segments: stale.length };
}
