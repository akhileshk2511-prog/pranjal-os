// Listing photo pipeline (architecture.md section 14).
// Upload (request time): validate by magic bytes, auto-rotate, strip EXIF and GPS, cap at 2400 px, tiny blur placeholder.
// media.process job (worker): AVIF + WebP variants at 480/960/1600, optional watermark with the Pranjal "P".
import 'server-only';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, asc, eq, isNull, max } from 'drizzle-orm';
import sharp from 'sharp';
import { withOrg } from '@/db/client';
import { listingMedia, listings, media } from '@/db/schema';
import { storage } from '@/integrations/storage';
import { photoReadiness } from './service';

export const VARIANT_WIDTHS = [480, 960, 1600] as const;
export const MAX_EDGE = 2400;
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'heif', 'avif', 'tiff', 'gif']);

export interface UploadResult {
  listingMediaId: string;
  mediaId: string;
  width: number;
  height: number;
}

export class UploadError extends Error {}

/** Normalises one image and attaches it to a listing. Runs inside the caller's org scope. */
export async function ingestListingPhoto(args: {
  orgId: string;
  userId: string;
  listingId: string;
  originalName: string;
  body: Buffer;
  watermark: boolean;
}): Promise<UploadResult> {
  if (args.body.length > MAX_UPLOAD_BYTES) throw new UploadError('Photos must be under 25 MB');
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
  try {
    meta = await sharp(args.body).metadata();
  } catch {
    throw new UploadError(`${args.originalName} is not an image we can read`);
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) throw new UploadError(`${args.originalName}: use JPG, PNG, WebP or HEIC`);

  // rotate() applies EXIF orientation; sharp drops all metadata (EXIF, GPS, XMP) unless withMetadata() is called.
  const { data: normalised, info } = await sharp(args.body)
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  const blur = await sharp(normalised).resize(16, 16, { fit: 'inside' }).webp({ quality: 40 }).toBuffer();
  const blurDataUrl = `data:image/webp;base64,${blur.toString('base64')}`;

  const mediaId = randomUUID();
  const key = `${args.orgId}/listings/${args.listingId}/${mediaId}/original.jpg`;
  await storage().put('public-media', key, normalised, { contentType: 'image/jpeg', immutable: true });

  return withOrg({ orgId: args.orgId, userId: args.userId }, async (tx) => {
    const [l] = await tx.select({ id: listings.id, segment: listings.segment }).from(listings).where(and(eq(listings.id, args.listingId), isNull(listings.deletedAt)));
    if (!l) throw new UploadError('Listing not found');
    await tx.insert(media).values({
      id: mediaId, organisationId: args.orgId, kind: 'image', bucket: 'public-media', storageKey: key, isPublic: true,
      originalName: args.originalName.slice(0, 200), mime: 'image/jpeg', sizeBytes: normalised.length, width: info.width, height: info.height,
      blurDataUrl, exifStripped: true, tags: args.watermark ? ['listing', 'watermark'] : ['listing'],
      createdBy: args.userId, updatedBy: args.userId,
    });
    const [pos] = await tx.select({ p: max(listingMedia.position) }).from(listingMedia).where(and(eq(listingMedia.listingId, l.id), isNull(listingMedia.deletedAt)));
    const [hasCover] = await tx.select({ id: listingMedia.id }).from(listingMedia).where(and(eq(listingMedia.listingId, l.id), eq(listingMedia.isCover, true), isNull(listingMedia.deletedAt))).limit(1);
    const [lm] = await tx
      .insert(listingMedia)
      .values({
        organisationId: args.orgId, listingId: l.id, mediaId, role: 'photo', position: (pos?.p ?? -1) + 1, isCover: !hasCover,
        alt: null, createdBy: args.userId, updatedBy: args.userId,
      })
      .returning({ id: listingMedia.id });
    const all = await tx
      .select({ role: listingMedia.role, roomTag: listingMedia.roomTag, isCover: listingMedia.isCover })
      .from(listingMedia)
      .where(and(eq(listingMedia.listingId, l.id), isNull(listingMedia.deletedAt)))
      .orderBy(asc(listingMedia.position));
    const r = photoReadiness(all, l.segment);
    await tx.update(listings).set({ photoReady: r.ready, photoReadiness: r.items, updatedBy: args.userId }).where(eq(listings.id, l.id));
    return { listingMediaId: lm!.id, mediaId, width: info.width, height: info.height };
  });
}

let watermarkCache: Buffer | null = null;
async function watermarkPng(width: number): Promise<Buffer> {
  if (!watermarkCache) watermarkCache = await readFile(join(process.cwd(), 'public/brand/PranjalProperties_icon_P.png'));
  const size = Math.max(32, Math.round(width * 0.08));
  const { data, info } = await sharp(watermarkCache).resize(size, size, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = Math.round(data[i]! * 0.35);
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

/** media.process: builds variants. Idempotent: re-running overwrites the same keys. */
export async function processListingMedia(orgId: string, mediaId: string): Promise<void> {
  await withOrg({ orgId }, async (tx) => {
    const [m] = await tx.select().from(media).where(eq(media.id, mediaId));
    if (!m || m.kind !== 'image') return;
    const original = await storage().get(m.bucket as 'public-media', m.storageKey);
    if (!original) throw new Error(`media ${mediaId}: original missing`);
    const base = m.storageKey.replace(/\/original\.[a-z]+$/, '');
    const watermark = m.tags.includes('watermark');
    const variants: Record<string, { key: string; width: number; format: 'avif' | 'webp' | 'jpeg' }> = {};
    for (const w of VARIANT_WIDTHS) {
      if (m.width && w > m.width && w !== VARIANT_WIDTHS[0]) continue;
      let img = sharp(original.body).resize({ width: w, withoutEnlargement: true });
      if (watermark) {
        const resized = await img.toBuffer({ resolveWithObject: true });
        const mark = await watermarkPng(resized.info.width);
        img = sharp(resized.data).composite([{ input: mark, gravity: 'southeast' }]);
      }
      const buf = await img.toBuffer();
      const webp = await sharp(buf).webp({ quality: 78 }).toBuffer();
      const avif = await sharp(buf).avif({ quality: 55, effort: 3 }).toBuffer();
      const wk = `${base}/w${w}.webp`;
      const ak = `${base}/w${w}.avif`;
      await storage().put('public-media', wk, webp, { contentType: 'image/webp', immutable: true });
      await storage().put('public-media', ak, avif, { contentType: 'image/avif', immutable: true });
      variants[`webp_${w}`] = { key: wk, width: w, format: 'webp' };
      variants[`avif_${w}`] = { key: ak, width: w, format: 'avif' };
    }
    await tx
      .update(media)
      .set({ variants, watermarkedKey: watermark ? `${base}/w${VARIANT_WIDTHS[VARIANT_WIDTHS.length - 1]}.webp` : null })
      .where(eq(media.id, mediaId));
  });
}
