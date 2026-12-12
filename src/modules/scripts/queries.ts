import 'server-only';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { callQueues, callScripts } from '@/db/schema';
import type { ScriptContent } from './render';

export interface ScriptRow {
  id: string;
  name: string;
  version: number;
  campaignId: string | null;
  isActive: boolean;
  content: ScriptContent;
  updatedAt: string;
  queueCount: number;
}

/** Latest version of every script family (family = name within the org). */
export async function listScripts(tx: Tx): Promise<ScriptRow[]> {
  const rows = await tx.execute<{
    id: string; name: string; version: number; campaign_id: string | null; is_active: boolean; content: ScriptContent; updated_at: string; queue_count: number;
  }>(sql`
    select distinct on (s.name) s.id, s.name, s.version, s.campaign_id, s.is_active, s.content, s.updated_at,
      (select count(*)::int from call_queues q join call_scripts s2 on s2.id = q.script_id
        where s2.name = s.name and q.deleted_at is null) as queue_count
    from call_scripts s
    where s.deleted_at is null
    order by s.name, s.version desc`);
  return rows.map((r) => ({
    id: r.id, name: r.name, version: r.version, campaignId: r.campaign_id, isActive: r.is_active,
    content: r.content, updatedAt: new Date(r.updated_at).toISOString(), queueCount: Number(r.queue_count),
  }));
}

export async function scriptVersions(tx: Tx, name: string) {
  return tx
    .select({ id: callScripts.id, version: callScripts.version, updatedAt: callScripts.updatedAt, createdBy: callScripts.createdBy, isActive: callScripts.isActive })
    .from(callScripts)
    .where(and(eq(callScripts.name, name), isNull(callScripts.deletedAt)))
    .orderBy(desc(callScripts.version));
}

/** The script a queue should show: the newest active version of the family its scriptId belongs to. */
export async function scriptForQueue(tx: Tx, queueId: string): Promise<{ id: string; name: string; version: number; content: ScriptContent } | null> {
  const [q] = await tx.select({ scriptId: callQueues.scriptId }).from(callQueues).where(eq(callQueues.id, queueId)).limit(1);
  let name: string | null = null;
  if (q?.scriptId) {
    const [s] = await tx.select({ name: callScripts.name }).from(callScripts).where(eq(callScripts.id, q.scriptId)).limit(1);
    name = s?.name ?? null;
  }
  const where = name
    ? and(eq(callScripts.name, name), eq(callScripts.isActive, true), isNull(callScripts.deletedAt))
    : and(eq(callScripts.isActive, true), isNull(callScripts.deletedAt));
  const [row] = await tx
    .select({ id: callScripts.id, name: callScripts.name, version: callScripts.version, content: callScripts.content })
    .from(callScripts)
    .where(where)
    .orderBy(desc(callScripts.version))
    .limit(1);
  return row ?? null;
}
