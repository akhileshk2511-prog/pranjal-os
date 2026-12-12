'use server';
import { updateTag } from 'next/cache';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { redirects } from '@/db/schema';
import type { Tx } from '@/db/client';
import { action, ActionError } from '@/lib/action';
import { findLoop, parseBulk, redirectInput } from './rules';
import { bumpRedirectVersion } from './version';

const TAG = 'cms:redirects';

function applied() {
  updateTag(TAG);
  bumpRedirectVersion();
}

async function activeRules(tx: Tx) {
  return tx.select({ fromPath: redirects.fromPath, toPath: redirects.toPath }).from(redirects).where(and(isNull(redirects.deletedAt), eq(redirects.isActive, true)));
}

export const saveRedirect = action(
  { module: 'cms', perm: 'edit', input: redirectInput, audit: { action: 'update', entityType: 'redirects' } },
  async ({ tx, session, input }) => {
    const [clash] = await tx
      .select({ id: redirects.id })
      .from(redirects)
      .where(and(eq(redirects.fromPath, input.fromPath), isNull(redirects.deletedAt), input.id ? ne(redirects.id, input.id) : undefined))
      .limit(1);
    if (clash) throw new ActionError(`${input.fromPath} already redirects somewhere`, { fromPath: ['Already used'] });
    if (input.isActive) {
      const loop = findLoop(await activeRules(tx), input);
      if (loop) throw new ActionError(`This would loop: ${loop.join(' to ')}`, { toPath: ['Creates a loop'] });
    }
    const values = { fromPath: input.fromPath, toPath: input.toPath, statusCode: input.statusCode, isActive: input.isActive, updatedBy: session.userId, updatedAt: new Date() };
    const [row] = input.id
      ? await tx.update(redirects).set({ ...values, isAuto: false }).where(and(eq(redirects.id, input.id), isNull(redirects.deletedAt))).returning({ id: redirects.id })
      : await tx.insert(redirects).values({ ...values, organisationId: session.orgId, createdBy: session.userId }).returning({ id: redirects.id });
    if (!row) throw new ActionError('This redirect was deleted');
    applied();
    return { id: row.id };
  },
);

export const deleteRedirect = action(
  { module: 'cms', perm: 'delete', input: z.object({ id: z.uuid() }), audit: { action: 'delete', entityType: 'redirects' } },
  async ({ tx, session, input }) => {
    await tx.update(redirects).set({ deletedAt: new Date(), updatedBy: session.userId }).where(eq(redirects.id, input.id));
    applied();
    return { id: input.id };
  },
);

export const importRedirects = action(
  { module: 'cms', perm: 'import', input: z.object({ text: z.string().max(100_000) }), audit: { action: 'import', entityType: 'redirects' } },
  async ({ tx, session, input, setAudit }) => {
    const rows = parseBulk(input.text);
    if (!rows.length) throw new ActionError('Paste one redirect per line: /old-path /new-path');
    const existing = await activeRules(tx);
    let added = 0;
    const skipped: string[] = [];
    for (const raw of rows) {
      const r = redirectInput.safeParse(raw);
      if (!r.success) {
        skipped.push(`${raw.fromPath}: ${r.error.issues[0]?.message ?? 'invalid'}`);
        continue;
      }
      if (existing.some((e) => e.fromPath === r.data.fromPath)) {
        skipped.push(`${r.data.fromPath}: already redirects`);
        continue;
      }
      const loop = findLoop(existing, r.data);
      if (loop) {
        skipped.push(`${r.data.fromPath}: would loop`);
        continue;
      }
      await tx.insert(redirects).values({ organisationId: session.orgId, fromPath: r.data.fromPath, toPath: r.data.toPath, statusCode: r.data.statusCode, createdBy: session.userId, updatedBy: session.userId });
      existing.push({ fromPath: r.data.fromPath, toPath: r.data.toPath });
      added++;
    }
    setAudit({ summary: `Imported ${added} redirects, skipped ${skipped.length}` });
    if (added) applied();
    return { added, skipped: skipped.slice(0, 50) };
  },
);
