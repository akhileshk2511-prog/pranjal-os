// POST /api/media/upload: multipart form with listingId, watermark ("1"/"0") and one or more files.
// Normalises each photo now (EXIF stripped, 2400 px cap, blur placeholder) and queues media.process for variants.
import { guardMutation, MB } from '@/lib/security/request-guard';
import type { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth';
import { enqueue } from '@/lib/jobs';
import { can } from '@/lib/rbac';
import { withOrg } from '@/db/client';
import { listingMediaItems, editableWhere } from '@/modules/listings/queries';
import { ingestListingPhoto, UploadError, type UploadResult } from '@/modules/listings/media-pipeline';
import { and, eq, isNull } from 'drizzle-orm';
import { listings } from '@/db/schema';

export async function POST(req: NextRequest): Promise<Response> {
  const blocked = guardMutation(req, 60 * MB);
  if (blocked) return blocked;
  const session = await getSession();
  if (!session) return Response.json({ error: 'Please sign in again' }, { status: 401 });
  if (!can(session, 'listings', 'edit')) return Response.json({ error: 'You cannot edit listings' }, { status: 403 });

  const form = await req.formData();
  const listingId = String(form.get('listingId') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) return Response.json({ error: 'Missing listing' }, { status: 400 });
  const watermark = form.get('watermark') !== '0';
  const files = form.getAll('files').filter((f): f is File => typeof f === 'object' && 'arrayBuffer' in f);
  if (files.length === 0) return Response.json({ error: 'No files received' }, { status: 400 });
  if (files.length > 40) return Response.json({ error: 'Upload up to 40 photos at a time' }, { status: 400 });

  const allowed = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [row] = await tx
      .select({ id: listings.id })
      .from(listings)
      .where(and(eq(listings.id, listingId), isNull(listings.deletedAt), editableWhere(session)))
      .limit(1);
    return !!row;
  });
  if (!allowed) return Response.json({ error: 'Listing not found, or you cannot edit it' }, { status: 404 });

  const done: UploadResult[] = [];
  const errors: string[] = [];
  for (const f of files) {
    try {
      const r = await ingestListingPhoto({
        orgId: session.orgId, userId: session.userId, listingId, originalName: f.name || 'photo.jpg',
        body: Buffer.from(await f.arrayBuffer()), watermark,
      });
      done.push(r);
      await enqueue('media.process', { orgId: session.orgId, mediaId: r.mediaId }, { singletonKey: `media:${r.mediaId}` }).catch((e: unknown) => {
        console.error('[media.upload] enqueue failed', e);
      });
    } catch (e) {
      errors.push(e instanceof UploadError ? e.message : `${f.name}: upload failed`);
      if (!(e instanceof UploadError)) console.error('[media.upload]', e);
    }
  }
  const media = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listingMediaItems(tx, listingId));
  return Response.json({ uploaded: done.length, errors, media }, { status: done.length ? 200 : 400 });
}
