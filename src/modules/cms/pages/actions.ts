'use server';
// Page builder actions (F12.2, F12.3). Every action runs through action(): RBAC on the cms module, an
// org-scoped transaction with RLS, an audit row and read-your-own-writes cache expiry.
import { updateTag } from 'next/cache';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { pages, pageVersions } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import type { Tx } from '@/db/client';
import type { Block } from '../blocks/registry';
import { autoRedirectTx, bumpRedirects } from '../redirects/core';
import { pageTags, publishPageTx } from './publish';
import { createPageInput, idInput, pathSchema, publishInput, rollbackInput, saveDraftInput, scheduleInput, seoSchema } from './schema';
import { templateBlocks } from './templates';

function expire(tagsToExpire: string[]) {
  for (const t of tagsToExpire) updateTag(t);
}

async function assertPathFree(tx: Tx, path: string, exceptId?: string) {
  const [clash] = await tx
    .select({ id: pages.id, title: pages.title })
    .from(pages)
    .where(and(eq(pages.slug, path), eq(pages.locale, 'en'), isNull(pages.deletedAt), exceptId ? ne(pages.id, exceptId) : undefined))
    .limit(1);
  if (clash) throw new ActionError(`"${clash.title}" already uses ${path}`, { path: ['This path is taken'] });
}

async function loadPage(tx: Tx, id: string) {
  const [p] = await tx.select().from(pages).where(and(eq(pages.id, id), isNull(pages.deletedAt))).limit(1);
  if (!p) throw new ActionError('This page was deleted');
  return p;
}

export const createPage = action(
  { module: 'cms', perm: 'create', input: createPageInput, audit: { action: 'create', entityType: 'pages' }, tags: ['cms:pages'] },
  async ({ tx, session, input }) => {
    await assertPathFree(tx, input.path);
    const [p] = await tx
      .insert(pages)
      .values({ organisationId: session.orgId, kind: 'landing', slug: input.path, title: input.title, draftBlocks: templateBlocks(input.template, input.title), seo: { title: input.title }, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: pages.id });
    return { id: p!.id };
  },
);

export const saveDraft = action(
  { module: 'cms', perm: 'edit', input: saveDraftInput.omit({ path: true }) },
  async ({ tx, session, input }) => {
    await loadPage(tx, input.id);
    const [r] = await tx
      .update(pages)
      .set({ title: input.title, draftBlocks: input.blocks, seo: input.seo, updatedAt: new Date(), updatedBy: session.userId })
      .where(eq(pages.id, input.id))
      .returning({ updatedAt: pages.updatedAt });
    return { savedAt: r!.updatedAt.toISOString(), blocks: input.blocks as Block[] };
  },
);

/** Moving a live page takes effect at once and leaves a 301 from the old path. */
export const changePath = action(
  { module: 'cms', perm: 'edit', input: z.object({ id: z.uuid(), path: pathSchema }), audit: { action: 'update', entityType: 'pages' } },
  async ({ tx, session, input, setAudit }) => {
    const p = await loadPage(tx, input.id);
    if (p.slug === input.path) return { path: p.slug, redirected: false };
    await assertPathFree(tx, input.path, p.id);
    await tx.update(pages).set({ slug: input.path, updatedAt: new Date(), updatedBy: session.userId }).where(eq(pages.id, p.id));
    const live = Boolean(p.publishedVersionId) && (p.status === 'published' || p.status === 'scheduled');
    if (live) await autoRedirectTx(tx, session.orgId, session.userId, p.slug, input.path);
    setAudit({ entityId: p.id, summary: `Path ${p.slug} to ${input.path}`, changes: { slug: { from: p.slug, to: input.path } } });
    expire(pageTags(p.slug, input.path));
    if (live) {
      expire(['cms:redirects']);
      bumpRedirects();
    }
    return { path: input.path, redirected: live };
  },
);

export const publishPage = action(
  { module: 'cms', perm: 'edit', input: publishInput, audit: { action: 'update', entityType: 'pages' } },
  async ({ tx, session, input, setAudit }) => {
    const p = await loadPage(tx, input.id);
    if (!(p.draftBlocks as Block[]).length) throw new ActionError('Add at least one block before publishing');
    const r = await publishPageTx(tx, { pageId: p.id, orgId: session.orgId, userId: session.userId, note: input.note });
    setAudit({ entityId: p.id, summary: `Published ${p.slug} (version ${r.version})` });
    expire(pageTags(p.slug));
    return r;
  },
);

export const schedulePage = action(
  { module: 'cms', perm: 'edit', input: scheduleInput, audit: { action: 'update', entityType: 'pages' } },
  async ({ tx, session, input, setAudit }) => {
    const p = await loadPage(tx, input.id);
    if (input.at.getTime() < Date.now() + 30_000) throw new ActionError('Pick a time at least a minute from now', { at: ['Too soon'] });
    if (input.at.getTime() > Date.now() + 366 * 86_400_000) throw new ActionError('Pick a time within a year', { at: ['Too far'] });
    if (!(p.draftBlocks as Block[]).length) throw new ActionError('Add at least one block first');
    await tx.update(pages).set({ status: 'scheduled', scheduledAt: input.at, updatedAt: new Date(), updatedBy: session.userId }).where(eq(pages.id, p.id));
    setAudit({ entityId: p.id, summary: `Scheduled ${p.slug} for ${input.at.toISOString()}` });
    expire(['cms:pages']);
    return { scheduledAt: input.at.toISOString() };
  },
);

export const cancelSchedule = action(
  { module: 'cms', perm: 'edit', input: idInput, audit: { action: 'update', entityType: 'pages' } },
  async ({ tx, session, input, setAudit }) => {
    const p = await loadPage(tx, input.id);
    setAudit({ entityId: p.id, summary: `Cancelled the scheduled publish of ${p.slug}` });
    const status = p.publishedVersionId ? 'published' : 'draft';
    await tx.update(pages).set({ status, scheduledAt: null, updatedAt: new Date(), updatedBy: session.userId }).where(eq(pages.id, p.id));
    expire(['cms:pages']);
    return { status };
  },
);

export const unpublishPage = action(
  { module: 'cms', perm: 'edit', input: idInput, audit: { action: 'update', entityType: 'pages' } },
  async ({ tx, session, input, setAudit }) => {
    const p = await loadPage(tx, input.id);
    await tx.update(pages).set({ status: 'draft', publishedVersionId: null, scheduledAt: null, updatedAt: new Date(), updatedBy: session.userId }).where(eq(pages.id, p.id));
    setAudit({ entityId: p.id, summary: `Unpublished ${p.slug}` });
    expire(pageTags(p.slug));
    return { ok: true };
  },
);

export const rollbackPage = action(
  { module: 'cms', perm: 'edit', input: rollbackInput, audit: { action: 'update', entityType: 'pages' } },
  async ({ tx, session, input, setAudit }) => {
    const p = await loadPage(tx, input.id);
    const [v] = await tx.select().from(pageVersions).where(and(eq(pageVersions.id, input.versionId), eq(pageVersions.pageId, p.id))).limit(1);
    if (!v) throw new ActionError('That version was not found');
    const r = await publishPageTx(tx, {
      pageId: p.id,
      orgId: session.orgId,
      userId: session.userId,
      note: `Rolled back to version ${v.version}`,
      blocks: v.blocks as Block[],
      seo: seoSchema.parse(v.seo ?? {}),
    });
    setAudit({ entityId: p.id, summary: `Rolled ${p.slug} back to version ${v.version} (now version ${r.version})` });
    expire(pageTags(p.slug));
    return r;
  },
);

/** Copies an old version into the draft without publishing it. */
export const restoreToDraft = action(
  { module: 'cms', perm: 'edit', input: rollbackInput },
  async ({ tx, session, input }) => {
    await loadPage(tx, input.id);
    const [v] = await tx.select().from(pageVersions).where(and(eq(pageVersions.id, input.versionId), eq(pageVersions.pageId, input.id))).limit(1);
    if (!v) throw new ActionError('That version was not found');
    await tx.update(pages).set({ draftBlocks: v.blocks, seo: v.seo, updatedAt: new Date(), updatedBy: session.userId }).where(eq(pages.id, input.id));
    return { blocks: v.blocks as Block[], seo: seoSchema.parse(v.seo ?? {}) };
  },
);

export const duplicatePage = action(
  { module: 'cms', perm: 'create', input: idInput, audit: { action: 'create', entityType: 'pages' }, tags: ['cms:pages'] },
  async ({ tx, session, input }) => {
    const p = await loadPage(tx, input.id);
    let path = `${p.slug}-copy`.slice(0, 110);
    for (let i = 2; i < 50; i++) {
      const [clash] = await tx.select({ id: pages.id }).from(pages).where(and(eq(pages.slug, path), isNull(pages.deletedAt))).limit(1);
      if (!clash) break;
      path = `${p.slug}-copy-${i}`.slice(0, 110);
    }
    const [n] = await tx
      .insert(pages)
      .values({ organisationId: session.orgId, kind: p.kind, slug: path, title: `${p.title} (copy)`.slice(0, 140), draftBlocks: p.draftBlocks, seo: p.seo, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: pages.id });
    return { id: n!.id };
  },
);

export const deletePage = action(
  { module: 'cms', perm: 'delete', input: idInput, audit: { action: 'delete', entityType: 'pages' } },
  async ({ tx, session, input, setAudit }) => {
    const p = await loadPage(tx, input.id);
    setAudit({ entityId: p.id, summary: `Deleted ${p.slug}` });
    await tx.update(pages).set({ deletedAt: new Date(), status: 'archived', publishedVersionId: null, updatedBy: session.userId }).where(eq(pages.id, p.id));
    expire(pageTags(p.slug));
    return { ok: true };
  },
);
