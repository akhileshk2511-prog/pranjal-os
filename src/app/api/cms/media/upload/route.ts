// POST /api/cms/media/upload: multipart form with optional folderId and one or more files (bulk upload).
// Each image is normalised now and queued on media.process for its AVIF/WebP variants.
import { guardMutation, MB } from '@/lib/security/request-guard';
import type { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth';
import { enqueue } from '@/lib/jobs';
import { can } from '@/lib/rbac';
import { ingestLibraryFile, LibraryUploadError, MAX_FILES_PER_UPLOAD } from '@/modules/cms/media/upload';

export async function POST(req: NextRequest): Promise<Response> {
  const blocked = guardMutation(req, 200 * MB);
  if (blocked) return blocked;
  const session = await getSession();
  if (!session) return Response.json({ error: 'Please sign in again' }, { status: 401 });
  // Library uploads are website content: media edit (directors, content editors). Listing photos use their own route.
  if (!can(session, 'media', 'edit')) return Response.json({ error: 'You cannot upload to the media library' }, { status: 403 });

  const form = await req.formData();
  const rawFolder = String(form.get('folderId') ?? '');
  const folderId = /^[0-9a-f-]{36}$/i.test(rawFolder) ? rawFolder : null;
  const files = form.getAll('files').filter((f): f is File => typeof f === 'object' && 'arrayBuffer' in f);
  if (files.length === 0) return Response.json({ error: 'No files received' }, { status: 400 });
  if (files.length > MAX_FILES_PER_UPLOAD) return Response.json({ error: `Upload up to ${MAX_FILES_PER_UPLOAD} files at a time` }, { status: 400 });

  const ids: string[] = [];
  const errors: string[] = [];
  for (const f of files) {
    try {
      const r = await ingestLibraryFile({ orgId: session.orgId, userId: session.userId, folderId, originalName: f.name || 'file', body: Buffer.from(await f.arrayBuffer()) });
      ids.push(r.mediaId);
      if (r.needsProcessing) {
        await enqueue('media.process', { orgId: session.orgId, mediaId: r.mediaId }, { singletonKey: `media:${r.mediaId}` }).catch((e: unknown) => {
          console.error('[cms.media.upload] enqueue failed', e);
        });
      }
    } catch (e) {
      errors.push(e instanceof LibraryUploadError ? e.message : `${f.name}: upload failed`);
      if (!(e instanceof LibraryUploadError)) console.error('[cms.media.upload]', e);
    }
  }
  return Response.json({ uploaded: ids.length, ids, errors }, { status: ids.length ? 200 : 400 });
}
