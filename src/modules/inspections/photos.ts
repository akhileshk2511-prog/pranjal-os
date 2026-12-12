// Private photo ingest for inspections and maintenance. Same normalising as listing photos (rotate, strip EXIF
// and GPS, 2000 px cap) but stored in the private bucket and only ever served through short lived signed URLs.
import 'server-only';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { Tx } from '@/db/client';
import { media } from '@/db/schema';
import { storage } from '@/integrations/storage';

export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'heif', 'avif']);

export class PhotoError extends Error {}

export async function normalisePhoto(body: Buffer, name: string): Promise<{ data: Buffer; width: number; height: number }> {
  if (body.length > MAX_PHOTO_BYTES) throw new PhotoError('Photos must be under 20 MB');
  let format: string | undefined;
  try {
    format = (await sharp(body).metadata()).format;
  } catch {
    throw new PhotoError(`${name} is not an image we can read`);
  }
  if (!format || !ACCEPTED.has(format)) throw new PhotoError(`${name}: use JPG, PNG, WebP or HEIC`);
  const { data, info } = await sharp(body)
    .rotate()
    .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Stores a normalised photo in private-docs and inserts its media row in the caller's transaction. */
export async function storePrivatePhoto(
  tx: Tx,
  a: { orgId: string; userId: string; folder: 'inspections' | 'maintenance'; ownerId: string; name: string; photo: { data: Buffer; width: number; height: number } },
): Promise<{ mediaId: string; url: string }> {
  const mediaId = randomUUID();
  const key = `${a.orgId}/${a.folder}/${a.ownerId}/${mediaId}.jpg`;
  await storage().put('private-docs', key, a.photo.data, { contentType: 'image/jpeg', immutable: true });
  await tx.insert(media).values({
    id: mediaId, organisationId: a.orgId, kind: 'image', bucket: 'private-docs', storageKey: key, isPublic: false,
    originalName: a.name.slice(0, 200), mime: 'image/jpeg', sizeBytes: a.photo.data.length, width: a.photo.width, height: a.photo.height,
    exifStripped: true, tags: [a.folder], createdBy: a.userId, updatedBy: a.userId,
  });
  return { mediaId, url: storage().url('private-docs', key, { expiresInSeconds: 3600 }) };
}
