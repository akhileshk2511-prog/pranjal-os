// Admin reads for the page builder.
import 'server-only';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { pages, pageVersions, users } from '@/db/schema';
import type { Block } from '../blocks/registry';
import type { PageSeo } from './schema';

export interface PageRow {
  id: string;
  title: string;
  path: string;
  status: 'draft' | 'scheduled' | 'published' | 'archived';
  isLive: boolean;
  hasChanges: boolean;
  publishedAt: string | null;
  scheduledAt: string | null;
  updatedAt: string;
  blockCount: number;
  version: number | null;
}

export async function listPages(tx: Tx): Promise<PageRow[]> {
  const rows = await tx
    .select({
      id: pages.id,
      title: pages.title,
      path: pages.slug,
      status: pages.status,
      publishedVersionId: pages.publishedVersionId,
      publishedAt: pages.publishedAt,
      scheduledAt: pages.scheduledAt,
      updatedAt: pages.updatedAt,
      blockCount: sql<number>`jsonb_array_length(${pages.draftBlocks})::int`,
      version: pageVersions.version,
      hasChanges: sql<boolean>`(${pageVersions.id} is null or ${pageVersions.blocks} is distinct from ${pages.draftBlocks} or ${pageVersions.seo} is distinct from ${pages.seo})`,
    })
    .from(pages)
    .leftJoin(pageVersions, eq(pageVersions.id, pages.publishedVersionId))
    .where(and(isNull(pages.deletedAt), sql`${pages.kind} <> 'home'`))
    .orderBy(desc(pages.updatedAt));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    path: r.path,
    status: r.status,
    isLive: Boolean(r.publishedVersionId) && (r.status === 'published' || r.status === 'scheduled'),
    hasChanges: Boolean(r.hasChanges),
    publishedAt: r.publishedAt?.toISOString() ?? null,
    scheduledAt: r.scheduledAt?.toISOString() ?? null,
    updatedAt: r.updatedAt.toISOString(),
    blockCount: r.blockCount,
    version: r.version ?? null,
  }));
}

export interface PageVersionRow {
  id: string;
  version: number;
  note: string | null;
  createdAt: string;
  by: string | null;
  isLive: boolean;
}

export interface PageForEdit extends PageRow {
  blocks: Block[];
  seo: PageSeo;
  versions: PageVersionRow[];
}

export async function getPageForEdit(tx: Tx, id: string): Promise<PageForEdit | null> {
  const all = await listPages(tx);
  const row = all.find((p) => p.id === id);
  if (!row) return null;
  const [page] = await tx.select({ draftBlocks: pages.draftBlocks, seo: pages.seo, publishedVersionId: pages.publishedVersionId }).from(pages).where(eq(pages.id, id)).limit(1);
  const versions = await tx
    .select({ id: pageVersions.id, version: pageVersions.version, note: pageVersions.note, createdAt: pageVersions.createdAt, by: users.fullName })
    .from(pageVersions)
    .leftJoin(users, eq(users.id, pageVersions.createdBy))
    .where(eq(pageVersions.pageId, id))
    .orderBy(desc(pageVersions.version))
    .limit(30);
  return {
    ...row,
    blocks: (page?.draftBlocks ?? []) as Block[],
    seo: (page?.seo ?? {}) as PageSeo,
    versions: versions.map((v) => ({ id: v.id, version: v.version, note: v.note, createdAt: v.createdAt.toISOString(), by: v.by ?? null, isLive: v.id === page?.publishedVersionId })),
  };
}

/** Paths in use, for the "path taken" check and the menu editor's link picker. */
export async function livePagePaths(tx: Tx): Promise<{ title: string; path: string }[]> {
  return tx
    .select({ title: pages.title, path: pages.slug })
    .from(pages)
    .where(and(isNull(pages.deletedAt), sql`${pages.publishedVersionId} is not null`, sql`${pages.status} in ('published','scheduled')`))
    .orderBy(asc(pages.slug));
}
