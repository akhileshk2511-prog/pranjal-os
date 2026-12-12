'use server';
// Media library writes: folders, alt text and captions, moves, AI caption suggestions, archive.
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { media, mediaFolders } from '@/db/schema';
import { captionAdapter } from '@/integrations/ai-captions';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { tags as cacheTags } from '@/lib/cache/tags';
import { can } from '@/lib/rbac';
import { pickerImages, type LibraryItem } from './queries';

const ids = z.array(z.uuid()).min(1).max(200);
const LIBRARY_BUCKETS = ['public-media', 'seed'];

export const createFolder = action(
  { module: 'media', perm: 'edit', input: z.object({ name: z.string().trim().min(1, 'Name the folder').max(60), parentId: z.uuid().nullable().optional() }), audit: { action: 'create', entityType: 'media_folders' } },
  async ({ tx, session, input }) => {
    const [dup] = await tx.select({ id: mediaFolders.id }).from(mediaFolders).where(and(sql`lower(${mediaFolders.name}) = ${input.name.toLowerCase()}`, isNull(mediaFolders.deletedAt)));
    if (dup) throw new ActionError('A folder with this name already exists');
    const [row] = await tx
      .insert(mediaFolders)
      .values({ organisationId: session.orgId, name: input.name, parentId: input.parentId ?? null, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: mediaFolders.id, name: mediaFolders.name });
    return row!;
  },
);

export const renameFolder = action(
  { module: 'media', perm: 'edit', input: z.object({ id: z.uuid(), name: z.string().trim().min(1).max(60) }), audit: { action: 'update', entityType: 'media_folders' } },
  async ({ tx, session, input }) => {
    const [row] = await tx.update(mediaFolders).set({ name: input.name, updatedBy: session.userId }).where(and(eq(mediaFolders.id, input.id), isNull(mediaFolders.deletedAt))).returning({ id: mediaFolders.id });
    if (!row) throw new ActionError('Folder not found');
    return row;
  },
);

export const deleteFolder = action(
  { module: 'media', perm: 'delete', input: z.object({ id: z.uuid() }), audit: { action: 'delete', entityType: 'media_folders' } },
  async ({ tx, session, input }) => {
    const [used] = await tx.select({ n: sql<number>`count(*)::int` }).from(media).where(and(eq(media.folderId, input.id), isNull(media.deletedAt)));
    if ((used?.n ?? 0) > 0) throw new ActionError('Move or archive the files in this folder first');
    const [row] = await tx.update(mediaFolders).set({ deletedAt: new Date(), updatedBy: session.userId }).where(eq(mediaFolders.id, input.id)).returning({ id: mediaFolders.id });
    if (!row) throw new ActionError('Folder not found');
    return row;
  },
);

const metaInput = z.object({
  id: z.uuid(),
  alt: z.string().trim().max(250).optional(),
  caption: z.string().trim().max(500).optional(),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(20).optional(),
});

export const updateMediaMeta = action(
  // Alt text changes what the public site shows, so expire post and area reads too.
  { module: 'media', perm: 'edit', input: metaInput, audit: { action: 'update', entityType: 'media' }, tags: [cacheTags.posts(), 'areas'] },
  async ({ tx, session, input }) => {
    const patch: Partial<typeof media.$inferInsert> = { updatedBy: session.userId };
    if (input.alt !== undefined) patch.alt = input.alt || null;
    if (input.caption !== undefined) patch.caption = input.caption || null;
    if (input.tags !== undefined) patch.tags = [...new Set(input.tags)];
    const [row] = await tx
      .update(media)
      .set(patch)
      .where(and(eq(media.id, input.id), isNull(media.deletedAt), inArray(media.bucket, LIBRARY_BUCKETS)))
      .returning({ id: media.id });
    if (!row) throw new ActionError('File not found');
    return row;
  },
);

export const moveMedia = action(
  { module: 'media', perm: 'edit', input: z.object({ ids, folderId: z.uuid().nullable() }), audit: { action: 'update', entityType: 'media' } },
  async ({ tx, session, input, setAudit }) => {
    if (input.folderId) {
      const [f] = await tx.select({ id: mediaFolders.id }).from(mediaFolders).where(and(eq(mediaFolders.id, input.folderId), isNull(mediaFolders.deletedAt)));
      if (!f) throw new ActionError('Folder not found');
    }
    const rows = await tx
      .update(media)
      .set({ folderId: input.folderId, updatedBy: session.userId })
      .where(and(inArray(media.id, input.ids), isNull(media.deletedAt), inArray(media.bucket, LIBRARY_BUCKETS)))
      .returning({ id: media.id });
    setAudit({ entityId: null, summary: `Moved ${rows.length} files` });
    return { moved: rows.length };
  },
);

/** Asks the caption adapter (mock unless live) for suggestions. Stored as ai_caption and ai_tags, never as alt. */
export const suggestCaptions = action(
  { module: 'media', perm: 'edit', input: z.object({ ids }), audit: { action: 'update', entityType: 'media' } },
  async ({ tx, input, setAudit }) => {
    const rows = await tx
      .select({ id: media.id, name: media.originalName, mime: media.mime, width: media.width, height: media.height, kind: media.kind })
      .from(media)
      .where(and(inArray(media.id, input.ids), isNull(media.deletedAt), inArray(media.bucket, LIBRARY_BUCKETS)));
    const adapter = captionAdapter();
    const out: { id: string; aiCaption: string; aiTags: string[] }[] = [];
    for (const r of rows) {
      if (r.kind !== 'image') continue;
      let s;
      try {
        s = await adapter.caption({ fileName: r.name ?? 'photo', mime: r.mime, width: r.width, height: r.height });
      } catch (e) {
        throw new ActionError(e instanceof Error ? e.message : 'Caption service unavailable');
      }
      await tx.update(media).set({ aiCaption: s.caption, aiTags: s.tags }).where(eq(media.id, r.id));
      out.push({ id: r.id, aiCaption: s.caption, aiTags: s.tags });
    }
    setAudit({ entityId: null, summary: `AI caption suggestions for ${out.length} images (${adapter.name})` });
    return { items: out, provider: adapter.name };
  },
);

/** Copies the AI suggestion into the caption, and into alt text where alt is empty. Editors review first. */
export const acceptAiCaption = action(
  { module: 'media', perm: 'edit', input: z.object({ id: z.uuid() }), audit: { action: 'update', entityType: 'media' }, tags: [cacheTags.posts(), 'areas'] },
  async ({ tx, session, input }) => {
    const [m] = await tx.select({ ai: media.aiCaption, alt: media.alt, aiTags: media.aiTags, tags: media.tags }).from(media).where(and(eq(media.id, input.id), isNull(media.deletedAt)));
    if (!m?.ai) throw new ActionError('No suggestion to use yet');
    const [row] = await tx
      .update(media)
      .set({ caption: m.ai, alt: m.alt || m.ai, tags: [...new Set([...m.tags, ...m.aiTags])], updatedBy: session.userId })
      .where(eq(media.id, input.id))
      .returning({ id: media.id, alt: media.alt, caption: media.caption });
    return row!;
  },
);

/** Soft-archives files. Files still used by a listing or a post cover are refused. */
export const archiveMedia = action(
  { module: 'media', perm: 'delete', input: z.object({ ids }), audit: { action: 'delete', entityType: 'media' } },
  async ({ tx, session, input, setAudit }) => {
    const used = (await tx.execute(sql`
      select distinct m.id from media m
      where m.id = any(${`{${input.ids.join(',')}}`}::uuid[]) and (
        exists (select 1 from listing_media lm where lm.media_id = m.id and lm.deleted_at is null)
        or exists (select 1 from posts p where p.cover_media_id = m.id and p.deleted_at is null)
        or exists (select 1 from area_guides g where g.hero_media_id = m.id and g.deleted_at is null))`)) as unknown as { id: string }[];
    if (used.length) throw new ActionError(`${used.length === 1 ? 'One file is' : `${used.length} files are`} still used on a listing or post`);
    const rows = await tx
      .update(media)
      .set({ deletedAt: new Date(), updatedBy: session.userId })
      .where(and(inArray(media.id, input.ids), isNull(media.deletedAt), inArray(media.bucket, LIBRARY_BUCKETS)))
      .returning({ id: media.id });
    setAudit({ entityId: null, summary: `Archived ${rows.length} files` });
    return { archived: rows.length };
  },
);

/** Image picker for the blog and area editors. Read only. */
export async function findImages(q: string): Promise<LibraryItem[]> {
  const session = await requireSession();
  if (!can(session, 'media', 'view')) return [];
  return pickerImages(session, q.trim().slice(0, 60));
}
