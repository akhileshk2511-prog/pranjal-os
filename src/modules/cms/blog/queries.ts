// Blog and guide reads. Admin reads run as the signed-in user (RLS). Public reads are cached per tag and
// include scheduled posts whose time has passed, so a scheduled post goes live within a minute even before
// the worker flips its status.
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { tags } from '@/lib/cache/tags';
import type { Session } from '@/lib/auth/types';
import { siteOrgId } from '@/modules/site/org';
import { imageUrl, listingCardByCode, tagAllListingReads } from '@/modules/site/search-queries';
import type { CardListing } from '@/modules/site/types';
import type { DocNode } from './doc';

type Row = Record<string, unknown>;
type Variants = Record<string, { key: string; width: number; format: string }> | null;
export type PostKind = 'blog' | 'guide';
export type PostStatus = 'draft' | 'scheduled' | 'published' | 'archived';

export interface PostListRow {
  id: string;
  kind: PostKind;
  title: string;
  slug: string;
  status: PostStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  updatedAt: string;
  categoryName: string | null;
  authorName: string | null;
  readingMinutes: number | null;
}

export interface PostEdit {
  id: string;
  kind: PostKind;
  title: string;
  slug: string;
  excerpt: string;
  body: DocNode;
  status: PostStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  categoryId: string | null;
  authorUserId: string | null;
  coverMediaId: string | null;
  coverUrl: string | null;
  relatedListingIds: string[];
  relatedMicroMarketIds: string[];
  relatedListings: { id: string; code: string; title: string }[];
  faqs: { q: string; a: string }[];
  seo: { title?: string; description?: string; noindex?: boolean; canonical?: string };
  updatedAt: string;
}

export interface Option {
  id: string;
  label: string;
}

/** Postgres array literal for a list of uuids (validated on write, so no quoting needed). */
const pgArray = (ids: string[]): string => `{${ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).join(',')}}`;
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);

function toListRow(r: Row): PostListRow {
  return {
    id: r.id as string, kind: r.kind as PostKind, title: r.title as string, slug: r.slug as string, status: r.status as PostStatus,
    scheduledAt: iso(r.scheduled_at), publishedAt: iso(r.published_at), updatedAt: iso(r.updated_at)!,
    categoryName: (r.category_name as string | null) ?? null, authorName: (r.author_name as string | null) ?? null,
    readingMinutes: (r.reading_minutes as number | null) ?? null,
  };
}

export async function listPosts(session: Session, f: { kind?: PostKind | 'all'; status?: PostStatus | 'all'; q?: string }): Promise<PostListRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select p.id, p.kind, p.title, p.slug, p.status, p.scheduled_at, p.published_at, p.updated_at, p.reading_minutes,
        c.name as category_name, u.full_name as author_name
      from posts p
      left join categories c on c.id = p.category_id
      left join users u on u.id = p.author_user_id
      where p.deleted_at is null
        ${f.kind && f.kind !== 'all' ? sql`and p.kind = ${f.kind}` : sql``}
        ${f.status && f.status !== 'all' ? sql`and p.status = ${f.status}` : sql``}
        ${f.q ? sql`and (p.title ilike ${'%' + f.q + '%'} or p.slug ilike ${'%' + f.q + '%'})` : sql``}
      order by coalesce(p.published_at, p.scheduled_at, p.updated_at) desc
      limit 200`)) as unknown as Row[];
    return rows.map(toListRow);
  });
}

export async function postCounts(session: Session): Promise<Record<PostStatus, number>> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = (await tx.execute(sql`select status, count(*)::int as n from posts where deleted_at is null group by status`)) as unknown as Row[];
    const out: Record<PostStatus, number> = { draft: 0, scheduled: 0, published: 0, archived: 0 };
    for (const r of rows) out[r.status as PostStatus] = r.n as number;
    return out;
  });
}

export async function getPostForEdit(session: Session, id: string): Promise<PostEdit | null> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [r] = (await tx.execute(sql`
      select p.*, m.bucket as cover_bucket, m.storage_key as cover_key, m.variants as cover_variants
      from posts p left join media m on m.id = p.cover_media_id
      where p.id = ${id} and p.deleted_at is null`)) as unknown as Row[];
    if (!r) return null;
    const relatedIds = (r.related_listing_ids as string[] | null) ?? [];
    const rel = relatedIds.length
      ? ((await tx.execute(sql`select id, code, title from listings where id = any(${pgArray(relatedIds)}::uuid[]) and deleted_at is null`)) as unknown as Row[])
      : [];
    return {
      id: r.id as string, kind: r.kind as PostKind, title: r.title as string, slug: r.slug as string, excerpt: (r.excerpt as string | null) ?? '',
      body: (r.body as DocNode | null) ?? { type: 'doc', content: [] }, status: r.status as PostStatus,
      scheduledAt: iso(r.scheduled_at), publishedAt: iso(r.published_at),
      categoryId: (r.category_id as string | null) ?? null, authorUserId: (r.author_user_id as string | null) ?? null,
      coverMediaId: (r.cover_media_id as string | null) ?? null,
      coverUrl: r.cover_key ? imageUrl(r.cover_bucket as string, r.cover_key as string, r.cover_variants as Variants, 480) : null,
      relatedListingIds: relatedIds, relatedMicroMarketIds: (r.related_micro_market_ids as string[] | null) ?? [],
      relatedListings: rel.map((x) => ({ id: x.id as string, code: x.code as string, title: x.title as string })),
      faqs: (r.faqs as { q: string; a: string }[] | null) ?? [], seo: (r.seo as PostEdit['seo'] | null) ?? {}, updatedAt: iso(r.updated_at)!,
    };
  });
}

/** Categories, authors (active users) and micro-markets for the editor pickers. */
export async function editorOptions(session: Session): Promise<{ categories: (Option & { kind: PostKind })[]; authors: Option[]; areas: Option[] }> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [cats, authors, areas] = await Promise.all([
      tx.execute(sql`select id, name, kind from categories where deleted_at is null order by kind, name`),
      tx.execute(sql`select id, full_name from users where deleted_at is null and is_active order by full_name`),
      tx.execute(sql`select id, name from micro_markets where deleted_at is null and is_published order by name`),
    ]);
    return {
      categories: (cats as unknown as Row[]).map((r) => ({ id: r.id as string, label: r.name as string, kind: r.kind as PostKind })),
      authors: (authors as unknown as Row[]).map((r) => ({ id: r.id as string, label: r.full_name as string })),
      areas: (areas as unknown as Row[]).map((r) => ({ id: r.id as string, label: r.name as string })),
    };
  });
}

/** Listing search for the "related listings" picker. */
export async function searchListingOptions(session: Session, q: string): Promise<{ id: string; code: string; title: string }[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select id, code, title from listings
      where deleted_at is null and is_published and (code ilike ${q + '%'} or title ilike ${'%' + q + '%'})
      order by published_at desc nulls last limit 8`)) as unknown as Row[];
    return rows.map((r) => ({ id: r.id as string, code: r.code as string, title: r.title as string }));
  });
}

// Public

export interface PublicPostCard {
  kind: PostKind;
  slug: string;
  href: string;
  title: string;
  excerpt: string | null;
  publishedAt: string;
  readingMinutes: number | null;
  categoryName: string | null;
  categorySlug: string | null;
  coverUrl: string | null;
  coverAlt: string | null;
}

export interface PublicPost extends PublicPostCard {
  body: DocNode;
  bodyText: string;
  updatedAt: string;
  authorName: string | null;
  authorTitle: string | null;
  faqs: { q: string; a: string }[];
  seo: { title?: string; description?: string; noindex?: boolean; canonical?: string };
  related: CardListing[];
  areas: { slug: string; name: string }[];
}

export const postHref = (kind: PostKind, slug: string) => (kind === 'guide' ? `/guides/${slug}` : `/blog/${slug}`);

const LIVE = sql`p.deleted_at is null and (p.status = 'published' or (p.status = 'scheduled' and p.scheduled_at <= now()))`;

function toCard(r: Row): PublicPostCard {
  const kind = r.kind as PostKind;
  return {
    kind, slug: r.slug as string, href: postHref(kind, r.slug as string), title: r.title as string, excerpt: (r.excerpt as string | null) ?? null,
    publishedAt: iso(r.live_at)!, readingMinutes: (r.reading_minutes as number | null) ?? null,
    categoryName: (r.category_name as string | null) ?? null, categorySlug: (r.category_slug as string | null) ?? null,
    coverUrl: r.cover_key ? imageUrl(r.cover_bucket as string, r.cover_key as string, r.cover_variants as Variants, 960) : null,
    coverAlt: (r.cover_alt as string | null) ?? null,
  };
}

const CARD_COLS = sql`p.kind, p.slug, p.title, p.excerpt, coalesce(p.published_at, p.scheduled_at) as live_at, p.reading_minutes,
  c.name as category_name, c.slug as category_slug, m.bucket as cover_bucket, m.storage_key as cover_key, m.variants as cover_variants, m.alt as cover_alt`;

/** Published posts of a kind, newest first; optionally one category. */
export async function publicPosts(kind: PostKind, categorySlug?: string): Promise<PublicPostCard[]> {
  'use cache';
  cacheLife('minutes');
  cacheTag(tags.posts(), tags.sitemap('posts'));
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select ${CARD_COLS}
      from posts p
      left join categories c on c.id = p.category_id
      left join media m on m.id = p.cover_media_id
      where ${LIVE} and p.kind = ${kind} and p.locale = 'en'
        ${categorySlug ? sql`and c.slug = ${categorySlug}` : sql``}
      order by coalesce(p.published_at, p.scheduled_at) desc
      limit 100`)) as unknown as Row[];
    return rows.map(toCard);
  });
}

export async function publicCategories(kind: PostKind): Promise<{ slug: string; name: string; count: number }[]> {
  'use cache';
  cacheLife('minutes');
  cacheTag(tags.posts());
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select c.slug, c.name, count(p.id)::int as n
      from categories c join posts p on p.category_id = c.id and ${LIVE}
      where c.deleted_at is null and c.kind = ${kind}
      group by c.slug, c.name order by c.name`)) as unknown as Row[];
    return rows.map((r) => ({ slug: r.slug as string, name: r.name as string, count: r.n as number }));
  });
}

export async function publicPost(kind: PostKind, slug: string): Promise<PublicPost | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag(tags.post(slug), tags.posts());
  tagAllListingReads();
  const orgId = await siteOrgId();
  const data = await withOrg({ orgId }, async (tx) => {
    const [r] = (await tx.execute(sql`
      select ${CARD_COLS}, p.body, p.body_text, p.updated_at, p.faqs, p.seo, p.related_listing_ids, p.related_micro_market_ids,
        u.full_name as author_name, u.title as author_title
      from posts p
      left join categories c on c.id = p.category_id
      left join media m on m.id = p.cover_media_id
      left join users u on u.id = p.author_user_id
      where ${LIVE} and p.kind = ${kind} and p.slug = ${slug} and p.locale = 'en'
      limit 1`)) as unknown as Row[];
    if (!r) return null;
    const relIds = (r.related_listing_ids as string[] | null) ?? [];
    const areaIds = (r.related_micro_market_ids as string[] | null) ?? [];
    const [codes, areas] = await Promise.all([
      relIds.length
        ? tx.execute(sql`select code from listings l where l.id = any(${pgArray(relIds)}::uuid[]) and l.is_published and l.deleted_at is null
            and l.status in ('available','on_hold','under_offer')`)
        : Promise.resolve([] as unknown[]),
      areaIds.length
        ? tx.execute(sql`select slug, name from micro_markets where id = any(${pgArray(areaIds)}::uuid[]) and deleted_at is null and is_published order by name`)
        : Promise.resolve([] as unknown[]),
    ]);
    return { r, codes: (codes as unknown as Row[]).map((x) => x.code as string), areas: (areas as unknown as Row[]).map((x) => ({ slug: x.slug as string, name: x.name as string })) };
  });
  if (!data) return null;
  const related = (await Promise.all(data.codes.map((c) => listingCardByCode(c)))).filter((c): c is CardListing => c !== null);
  const r = data.r;
  return {
    ...toCard(r),
    body: (r.body as DocNode | null) ?? { type: 'doc', content: [] },
    bodyText: (r.body_text as string | null) ?? '',
    updatedAt: iso(r.updated_at)!,
    authorName: (r.author_name as string | null) ?? null,
    authorTitle: (r.author_title as string | null) ?? null,
    faqs: (r.faqs as { q: string; a: string }[] | null) ?? [],
    seo: (r.seo as PublicPost['seo'] | null) ?? {},
    related,
    areas: data.areas,
  };
}

/** Slugs for generateStaticParams and the sitemap. */
export async function publicPostSlugs(kind?: PostKind): Promise<{ kind: PostKind; slug: string; updatedAt: string }[]> {
  'use cache';
  cacheLife('minutes');
  cacheTag(tags.posts(), tags.sitemap('posts'));
  const orgId = await siteOrgId();
  return withOrg({ orgId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select p.kind, p.slug, p.updated_at from posts p where ${LIVE} and p.locale = 'en' ${kind ? sql`and p.kind = ${kind}` : sql``}
      order by p.slug`)) as unknown as Row[];
    return rows.map((r) => ({ kind: r.kind as PostKind, slug: r.slug as string, updatedAt: iso(r.updated_at)! }));
  });
}
