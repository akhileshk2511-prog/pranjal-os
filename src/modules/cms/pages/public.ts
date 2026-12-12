// Public reads for builder pages: one cached entry per path, expired on publish (cms-page:{path}).
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { pages, pageVersions } from '@/db/schema';
import { tags } from '@/lib/cache/tags';
import { siteOrgId } from '@/modules/site/org';
import type { Block } from '../blocks/registry';
import { CMS_PAGES_TAG, cmsPathTag } from './publish';
import type { PageSeo } from './schema';

export interface PublishedPage {
  id: string;
  title: string;
  path: string;
  blocks: Block[];
  seo: PageSeo;
  publishedAt: string | null;
}

const LIVE = sql`${pages.publishedVersionId} is not null and ${pages.status} in ('published','scheduled')`;

export async function getPublishedPage(path: string): Promise<PublishedPage | null> {
  'use cache';
  cacheLife('days');
  cacheTag(cmsPathTag(path), CMS_PAGES_TAG);
  const orgId = await siteOrgId();
  cacheTag(tags.orgSite(orgId));
  const [r] = await withOrg({ orgId }, (tx) =>
    tx
      .select({ id: pages.id, title: pages.title, path: pages.slug, blocks: pageVersions.blocks, seo: pageVersions.seo, publishedAt: pages.publishedAt })
      .from(pages)
      .innerJoin(pageVersions, eq(pageVersions.id, pages.publishedVersionId))
      .where(and(eq(pages.slug, path), eq(pages.locale, 'en'), isNull(pages.deletedAt), LIVE))
      .limit(1),
  );
  if (!r) return null;
  return { id: r.id, title: r.title, path: r.path, blocks: r.blocks as Block[], seo: (r.seo ?? {}) as PageSeo, publishedAt: r.publishedAt?.toISOString() ?? null };
}

/** Live builder page paths, for generateStaticParams and the sitemap. */
export async function publishedPagePaths(): Promise<{ path: string; updatedAt: string; noindex: boolean }[]> {
  'use cache';
  cacheLife('days');
  cacheTag(CMS_PAGES_TAG, tags.sitemap('pages'));
  const orgId = await siteOrgId();
  const rows = await withOrg({ orgId }, (tx) =>
    tx
      .select({ path: pages.slug, updatedAt: pages.publishedAt, seo: pageVersions.seo })
      .from(pages)
      .innerJoin(pageVersions, eq(pageVersions.id, pages.publishedVersionId))
      .where(and(isNull(pages.deletedAt), eq(pages.locale, 'en'), LIVE, sql`${pages.kind} <> 'home'`)),
  );
  return rows.map((r) => ({ path: r.path, updatedAt: (r.updatedAt ?? new Date(0)).toISOString(), noindex: Boolean((r.seo as PageSeo | null)?.noindex) }));
}

/** Draft read for the editor preview (staff only; caller checks the session). */
export async function getDraftPage(orgId: string, id: string): Promise<{ title: string; path: string; blocks: Block[] } | null> {
  const [r] = await withOrg({ orgId }, (tx) =>
    tx.select({ title: pages.title, path: pages.slug, blocks: pages.draftBlocks }).from(pages).where(and(eq(pages.id, id), isNull(pages.deletedAt))).limit(1),
  );
  return r ? { title: r.title, path: r.path, blocks: r.blocks as Block[] } : null;
}
