'use server';
// Push a segment to Meta Custom Audiences or Google Customer Match (mock until live keys are set).
import { sql } from 'drizzle-orm';
import { after } from 'next/server';
import { z } from 'zod';
import { action, ActionError } from '@/lib/action';
import { enqueue } from '@/lib/jobs';

export const syncAudience = action(
  { module: 'ads', perm: 'edit', input: z.object({ segmentId: z.uuid(), platform: z.enum(['meta', 'google']) }), audit: { action: 'send', entityType: 'audience_syncs' }, tags: ['audiences'] },
  async ({ tx, session, input, setAudit }) => {
    const [seg] = (await tx.execute(sql`select id, name from segments where id = ${input.segmentId} and deleted_at is null`)) as unknown as { id: string; name: string }[];
    if (!seg) throw new ActionError('Segment not found');
    const [row] = (await tx.execute(sql`
      insert into audience_syncs (organisation_id, segment_id, platform, status, created_by, updated_by)
      values (${session.orgId}, ${seg.id}, ${input.platform}, 'pending', ${session.userId}, ${session.userId})
      on conflict (segment_id, platform) do update set status = case when audience_syncs.status = 'running' then audience_syncs.status else 'pending' end,
        error = null, deleted_at = null, updated_by = excluded.updated_by, updated_at = now()
      returning id, status`)) as unknown as { id: string; status: string }[];
    if (row!.status === 'running') throw new ActionError('This audience is already uploading');
    setAudit({ entityId: row!.id, summary: `${seg.name} to ${input.platform === 'meta' ? 'Meta' : 'Google'}` });
    after(() => enqueue('ads.audience', { orgId: session.orgId, audienceSyncId: row!.id }, { singletonKey: `aud:${row!.id}`, singletonSeconds: 10 }));
    return { id: row!.id };
  },
);
