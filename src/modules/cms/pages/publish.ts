// Publishing core (F12.3): every publish writes an immutable page_versions row; rollback republishes an
// older snapshot as a new version, so history only grows. Shared by server actions and the scheduler job.
import 'server-only';
import { and, desc, eq, isNull, lte, sql } from 'drizzle-orm';
import { ownerDb, withOrg, type Tx } from '@/db/client';
import { pages, pageVersions } from '@/db/schema';
import { tags } from '@/lib/cache/tags';
import type { Block } from '../blocks/registry';
import type { PageSeo } from './schema';

export const cmsPathTag = (path: string) => `cms-page:${path}`;
export const CMS_PAGES_TAG = 'cms:pages';

export function pageTags(...paths: (string | null | undefined)[]): string[] {
  const out = new Set<string>([CMS_PAGES_TAG, tags.sitemap('pages')]);
  for (const p of paths) if (p) out.add(cmsPathTag(p));
  return [...out];
}

export async function nextVersion(tx: Tx, pageId: string): Promise<number> {
  const [r] = await tx.select({ v: sql<number>`coalesce(max(${pageVersions.version}), 0)::int` }).from(pageVersions).where(eq(pageVersions.pageId, pageId));
  return (r?.v ?? 0) + 1;
}

export interface PublishResult {
  pageId: string;
  path: string;
  version: number;
  versionId: string;
}

/** Snapshots the draft (or the given blocks, for rollback) as a new version and makes it live. */
export async function publishPageTx(
  tx: Tx,
  opts: { pageId: string; orgId: string; userId: string | null; note?: string; blocks?: Block[]; seo?: PageSeo | null; now?: Date },
): Promise<PublishResult> {
  const [page] = await tx.select().from(pages).where(and(eq(pages.id, opts.pageId), isNull(pages.deletedAt))).for('update').limit(1);
  if (!page) throw new Error('Page not found');
  const blocks = opts.blocks ?? (page.draftBlocks as Block[]);
  const seo = opts.seo !== undefined ? opts.seo : page.seo;
  const version = await nextVersion(tx, page.id);
  const [v] = await tx
    .insert(pageVersions)
    .values({ organisationId: opts.orgId, pageId: page.id, version, blocks, seo, note: opts.note ?? null, createdBy: opts.userId })
    .returning({ id: pageVersions.id });
  const now = opts.now ?? new Date();
  await tx
    .update(pages)
    .set({
      status: 'published',
      publishedVersionId: v!.id,
      publishedAt: now,
      scheduledAt: null,
      ...(opts.blocks ? { draftBlocks: opts.blocks, seo } : {}),
      updatedAt: now,
      updatedBy: opts.userId,
    })
    .where(eq(pages.id, page.id));
  return { pageId: page.id, path: page.slug, version, versionId: v!.id };
}

/** Latest versions for the history panel. */
export async function listVersions(tx: Tx, pageId: string, limit = 30) {
  return tx
    .select({ id: pageVersions.id, version: pageVersions.version, note: pageVersions.note, createdAt: pageVersions.createdAt, createdBy: pageVersions.createdBy })
    .from(pageVersions)
    .where(eq(pageVersions.pageId, pageId))
    .orderBy(desc(pageVersions.version))
    .limit(limit);
}

/**
 * Scheduler: publishes every page whose scheduled time has passed. Runs on the minute tick (pg-boss
 * reminder.tick). Returns the tags to expire; the worker cannot call updateTag, so it posts them to
 * /api/cms/revalidate on the web server.
 */
export async function publishDuePages(now: Date = new Date()): Promise<{ published: PublishResult[]; tags: string[] }> {
  const due = await ownerDb()
    .select({ id: pages.id, orgId: pages.organisationId, by: pages.updatedBy })
    .from(pages)
    .where(and(eq(pages.status, 'scheduled'), lte(pages.scheduledAt, now), isNull(pages.deletedAt)))
    .limit(50);
  const published: PublishResult[] = [];
  for (const d of due) {
    try {
      const r = await withOrg({ orgId: d.orgId }, (tx) => publishPageTx(tx, { pageId: d.id, orgId: d.orgId, userId: d.by, note: 'Scheduled publish', now }));
      published.push(r);
    } catch (e) {
      console.error('[cms] scheduled publish failed', d.id, e);
    }
  }
  return { published, tags: pageTags(...published.map((p) => p.path)) };
}
