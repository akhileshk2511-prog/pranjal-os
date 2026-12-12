// Media library upload (F12.6). Images go through the same normalisation as listing photos (EXIF and GPS
// stripped, 2400 px cap, blur placeholder) and the same media.process job for AVIF/WebP variants. PDFs are
// stored as documents. Runs inside the caller's org scope.
import 'server-only';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { withOrg } from '@/db/client';
import { media, mediaFolders } from '@/db/schema';
import { storage } from '@/integrations/storage';
import { and, eq, isNull } from 'drizzle-orm';

export const MAX_LIBRARY_BYTES = 25 * 1024 * 1024;
export const MAX_FILES_PER_UPLOAD = 50;
const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif', 'avif', 'tiff', 'gif']);

export class LibraryUploadError extends Error {}

/** True when the bytes start like a PDF. We never trust the browser's content type. */
export function looksLikePdf(body: Buffer): boolean {
  return body.subarray(0, 5).toString('latin1') === '%PDF-';
}

export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  return base.replace(/[^\w.\- ()]+/g, '_').slice(0, 180) || 'file';
}

export async function ingestLibraryFile(args: {
  orgId: string;
  userId: string;
  folderId: string | null;
  originalName: string;
  body: Buffer;
}): Promise<{ mediaId: string; kind: 'image' | 'document'; needsProcessing: boolean }> {
  const name = cleanFileName(args.originalName);
  if (args.body.length === 0) throw new LibraryUploadError(`${name} is empty`);
  if (args.body.length > MAX_LIBRARY_BYTES) throw new LibraryUploadError(`${name}: files must be under 25 MB`);

  if (args.folderId) {
    const ok = await withOrg({ orgId: args.orgId, userId: args.userId }, async (tx) =>
      (await tx.select({ id: mediaFolders.id }).from(mediaFolders).where(and(eq(mediaFolders.id, args.folderId!), isNull(mediaFolders.deletedAt)))).length > 0,
    );
    if (!ok) throw new LibraryUploadError('Folder not found');
  }

  const mediaId = randomUUID();
  if (looksLikePdf(args.body)) {
    const key = `${args.orgId}/library/${mediaId}/original.pdf`;
    await storage().put('public-media', key, args.body, { contentType: 'application/pdf', immutable: true });
    await withOrg({ orgId: args.orgId, userId: args.userId }, (tx) =>
      tx.insert(media).values({
        id: mediaId, organisationId: args.orgId, folderId: args.folderId, kind: 'document', bucket: 'public-media', storageKey: key, isPublic: true,
        originalName: name, mime: 'application/pdf', sizeBytes: args.body.length, tags: ['library'], createdBy: args.userId, updatedBy: args.userId,
      }),
    );
    return { mediaId, kind: 'document', needsProcessing: false };
  }

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
  try {
    meta = await sharp(args.body).metadata();
  } catch {
    throw new LibraryUploadError(`${name}: use JPG, PNG, WebP, HEIC or PDF`);
  }
  if (!meta.format || !IMAGE_FORMATS.has(meta.format)) throw new LibraryUploadError(`${name}: use JPG, PNG, WebP, HEIC or PDF`);
  const keepAlpha = meta.format === 'png' && meta.hasAlpha;
  const pipeline = sharp(args.body).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true });
  const { data, info } = keepAlpha
    ? await pipeline.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true })
    : await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  const blur = await sharp(data).resize(16, 16, { fit: 'inside' }).webp({ quality: 40 }).toBuffer();
  const ext = keepAlpha ? 'png' : 'jpg';
  const mime = keepAlpha ? 'image/png' : 'image/jpeg';
  const key = `${args.orgId}/library/${mediaId}/original.${ext}`;
  await storage().put('public-media', key, data, { contentType: mime, immutable: true });
  await withOrg({ orgId: args.orgId, userId: args.userId }, (tx) =>
    tx.insert(media).values({
      id: mediaId, organisationId: args.orgId, folderId: args.folderId, kind: 'image', bucket: 'public-media', storageKey: key, isPublic: true,
      originalName: name, mime, sizeBytes: data.length, width: info.width, height: info.height,
      blurDataUrl: `data:image/webp;base64,${blur.toString('base64')}`, exifStripped: true, tags: ['library'],
      createdBy: args.userId, updatedBy: args.userId,
    }),
  );
  return { mediaId, kind: 'image', needsProcessing: true };
}
