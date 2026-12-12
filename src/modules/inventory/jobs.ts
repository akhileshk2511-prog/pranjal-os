// Worker: unit.hold.expire. Enqueued at the hold's expiry; releases that unit if the hold is still due, then sweeps
// any other expired holds in the org (a backstop for jobs lost while the worker was down). Idempotent.
import type { Job } from 'pg-boss';
import { withOrg } from '@/db/client';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { notify } from '@/modules/tasks/notify';
import { publishUnitChanges, releaseExpiredHolds } from './core';

export async function expireHolds(orgId: string): Promise<number> {
  const released = await withOrg({ orgId }, async (tx) => {
    const list = await releaseExpiredHolds(tx);
    for (const r of list) {
      if (!r.holderId) continue;
      await notify(tx, {
        orgId,
        userId: r.holderId,
        type: 'unit_hold_expired',
        title: `Hold on unit ${r.unitNumber} ended`,
        body: 'The unit is back on sale. Hold it again from the inventory grid if the client is still keen.',
        url: `/app/projects/${r.change.projectId}/inventory?unit=${r.change.id}`,
        entityType: 'units',
        entityId: r.change.id,
        tone: 'warning',
      });
    }
    return list;
  });
  if (released.length) await publishUnitChanges(orgId, released.map((r) => r.change));
  return released.length;
}

export async function unitHoldExpire(jobs: Job<QueuePayloads['unit.hold.expire']>[]): Promise<void> {
  const orgs = new Set(jobs.map((j) => j.data.orgId));
  for (const orgId of orgs) await expireHolds(orgId);
}
