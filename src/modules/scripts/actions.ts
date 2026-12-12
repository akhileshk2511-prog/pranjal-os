'use server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { callScripts } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import type { Tx } from '@/db/client';
import { archiveScriptInput, restoreVersionInput, saveScriptInput } from './schema';

async function maxVersion(tx: Tx, name: string): Promise<number> {
  const r = await tx.execute<{ v: number }>(sql`select coalesce(max(version), 0)::int as v from call_scripts where name = ${name}`);
  return Number(r[0]?.v ?? 0);
}

/** Saving never edits a row: it writes version N+1 and makes it the only active version of the family. */
export const saveScript = action(
  { module: 'call_queues', perm: 'edit', input: saveScriptInput, audit: { action: 'update', entityType: 'call_scripts' } },
  async ({ tx, session, input, setAudit }) => {
    let family = input.name;
    if (input.scriptId) {
      const [cur] = await tx.select({ name: callScripts.name }).from(callScripts).where(eq(callScripts.id, input.scriptId)).limit(1);
      if (!cur) throw new ActionError('Script not found');
      family = cur.name;
      if (input.name !== family) {
        // Renaming the family renames every version so history stays together.
        const [clash] = await tx.select({ id: callScripts.id }).from(callScripts).where(and(eq(callScripts.name, input.name), isNull(callScripts.deletedAt))).limit(1);
        if (clash) throw new ActionError('Another script already has this name', { name: ['Pick a different name'] });
        await tx.update(callScripts).set({ name: input.name, updatedBy: session.userId }).where(eq(callScripts.name, family));
        family = input.name;
      }
    } else {
      const [clash] = await tx.select({ id: callScripts.id }).from(callScripts).where(and(eq(callScripts.name, input.name), isNull(callScripts.deletedAt))).limit(1);
      if (clash) throw new ActionError('Another script already has this name', { name: ['Pick a different name'] });
    }
    const v = await maxVersion(tx, family);
    await tx.update(callScripts).set({ isActive: false }).where(eq(callScripts.name, family));
    const [row] = await tx
      .insert(callScripts)
      .values({
        organisationId: session.orgId,
        name: family,
        campaignId: input.campaignId ?? null,
        version: Number(v) + 1,
        content: input.content,
        isActive: true,
        createdBy: session.userId,
        updatedBy: session.userId,
      })
      .returning({ id: callScripts.id, version: callScripts.version, name: callScripts.name });
    setAudit({ entityId: row!.id, summary: `Saved ${family} v${row!.version}` });
    return row!;
  },
);

/** Make an older version live again by copying it forward as a new version. */
export const restoreScriptVersion = action(
  { module: 'call_queues', perm: 'edit', input: restoreVersionInput, audit: { action: 'update', entityType: 'call_scripts' } },
  async ({ tx, session, input, setAudit }) => {
    const [old] = await tx.select().from(callScripts).where(eq(callScripts.id, input.scriptId)).limit(1);
    if (!old) throw new ActionError('Version not found');
    const v = await maxVersion(tx, old.name);
    await tx.update(callScripts).set({ isActive: false }).where(eq(callScripts.name, old.name));
    const [row] = await tx
      .insert(callScripts)
      .values({ organisationId: session.orgId, name: old.name, campaignId: old.campaignId, version: Number(v) + 1, content: old.content, isActive: true, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: callScripts.id, version: callScripts.version });
    setAudit({ entityId: row!.id, summary: `Restored ${old.name} v${old.version} as v${row!.version}` });
    return row!;
  },
);

export const archiveScript = action(
  { module: 'call_queues', perm: 'edit', input: archiveScriptInput, audit: { action: 'update', entityType: 'call_scripts' } },
  async ({ tx, session, input }) => {
    const [cur] = await tx.select({ name: callScripts.name }).from(callScripts).where(eq(callScripts.id, input.scriptId)).limit(1);
    if (!cur) throw new ActionError('Script not found');
    await tx
      .update(callScripts)
      .set({ deletedAt: input.archived ? new Date() : null, updatedBy: session.userId })
      .where(eq(callScripts.name, cur.name));
    return { id: input.scriptId };
  },
);
