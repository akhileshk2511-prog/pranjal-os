// Media library reads. Shows public website media (CMS uploads and listing photos); private documents
// (KYC, recordings, inspections) live in their own buckets and never appear here.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { imageUrl } from '@/modules/site/search-queries';

type Row = Record<string, unknown>;
type Variants = Record<string, { key: string; width: number; format: string }> | null;

export type FolderFilter = 'all' | 'unfiled' | 'listings' | string;

export interface LibraryItem {
  id: string;
  kind: 'image' | 'video' | 'document' | 'audio';
  url: string;
  thumbUrl: string;
  originalName: string | null;
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  caption: string | null;
  aiCaption: string | null;
  aiTags: string[];
  tags: string[];
  folderId: string | null;
  blurDataUrl: string | null;
  processed: boolean;
  createdAt: string;
}

export interface FolderRow {
  id: string;
  name: string;
  parentId: string | null;
  count: number;
}

const PUBLIC_MEDIA = sql`m.deleted_at is null and m.bucket in ('public-media', 'seed')`;
const isListing = sql`('listing' = any(m.tags) or 'seed' = any(m.tags))`;

export function toItem(r: Row): LibraryItem {
  const variants = r.variants as Variants;
  const bucket = r.bucket as string;
  const key = r.storage_key as string;
  return {
    id: r.id as string,
    kind: r.kind as LibraryItem['kind'],
    url: imageUrl(bucket, key, variants, 1600),
    thumbUrl: r.kind === 'image' ? imageUrl(bucket, key, variants, 480) : imageUrl(bucket, key, null),
    originalName: (r.original_name as string | null) ?? null,
    mime: r.mime as string,
    sizeBytes: r.size_bytes as number,
    width: (r.width as number | null) ?? null,
    height: (r.height as number | null) ?? null,
    alt: (r.alt as string | null) ?? null,
    caption: (r.caption as string | null) ?? null,
    aiCaption: (r.ai_caption as string | null) ?? null,
    aiTags: (r.ai_tags as string[] | null) ?? [],
    tags: (r.tags as string[] | null) ?? [],
    folderId: (r.folder_id as string | null) ?? null,
    blurDataUrl: (r.blur_data_url as string | null) ?? null,
    processed: bucket === 'seed' || Boolean(variants && Object.keys(variants).length) || r.kind !== 'image',
    createdAt: new Date(r.created_at as string).toISOString(),
  };
}

export const PAGE_SIZE = 60;

export async function listLibrary(
  session: Session,
  f: { folder: FolderFilter; q?: string; missingAlt?: boolean; page?: number },
): Promise<{ items: LibraryItem[]; total: number }> {
  const page = Math.max(0, f.page ?? 0);
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const where = sql`${PUBLIC_MEDIA}
      ${f.folder === 'unfiled' ? sql`and m.folder_id is null and not ${isListing}` : f.folder === 'listings' ? sql`and ${isListing}` : f.folder === 'all' ? sql`and not ${isListing}` : sql`and m.folder_id = ${f.folder}`}
      ${f.q ? sql`and (m.original_name ilike ${'%' + f.q + '%'} or m.alt ilike ${'%' + f.q + '%'} or m.caption ilike ${'%' + f.q + '%'} or ${f.q.toLowerCase()} = any(m.tags))` : sql``}
      ${f.missingAlt ? sql`and m.kind = 'image' and coalesce(m.alt, '') = ''` : sql``}`;
    const [rows, count] = await Promise.all([
      tx.execute(sql`select m.* from media m where ${where} order by m.created_at desc, m.id limit ${PAGE_SIZE} offset ${page * PAGE_SIZE}`),
      tx.execute(sql`select count(*)::int as n from media m where ${where}`),
    ]);
    return { items: (rows as unknown as Row[]).map(toItem), total: ((count as unknown as Row[])[0]?.n as number) ?? 0 };
  });
}

export async function listFolders(session: Session): Promise<{ folders: FolderRow[]; unfiled: number; listings: number; all: number }> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [folders, counts] = await Promise.all([
      tx.execute(sql`
        select f.id, f.name, f.parent_id, (select count(*)::int from media m where m.folder_id = f.id and ${PUBLIC_MEDIA}) as n
        from media_folders f where f.deleted_at is null order by f.name`),
      tx.execute(sql`
        select
          count(*) filter (where not ${isListing})::int as all_n,
          count(*) filter (where m.folder_id is null and not ${isListing})::int as unfiled_n,
          count(*) filter (where ${isListing})::int as listing_n
        from media m where ${PUBLIC_MEDIA}`),
    ]);
    const c = (counts as unknown as Row[])[0] ?? {};
    return {
      folders: (folders as unknown as Row[]).map((r) => ({ id: r.id as string, name: r.name as string, parentId: (r.parent_id as string | null) ?? null, count: r.n as number })),
      all: (c.all_n as number) ?? 0,
      unfiled: (c.unfiled_n as number) ?? 0,
      listings: (c.listing_n as number) ?? 0,
    };
  });
}

/** Images for the picker in the blog and area editors. */
export async function pickerImages(session: Session, q: string): Promise<LibraryItem[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select m.* from media m
      where ${PUBLIC_MEDIA} and m.kind = 'image'
        ${q ? sql`and (m.original_name ilike ${'%' + q + '%'} or m.alt ilike ${'%' + q + '%'})` : sql`and not ${isListing}`}
      order by m.created_at desc limit 48`)) as unknown as Row[];
    return rows.map(toItem);
  });
}
