// POST /api/inspections/photos: multipart form.
//   target=inspection: inspectionId, index (checklist item index) or meter (meter name), files[]
//   target=maintenance: requestId, files[]
// Photos go to the private bucket; the response carries signed URLs valid for an hour.
import { guardMutation, MB } from '@/lib/security/request-guard';
import type { NextRequest } from 'next/server';
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { inspections, maintenanceRequests } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { inspectionScope } from '@/modules/inspections/queries';
import { normalisePhoto, PhotoError, storePrivatePhoto } from '@/modules/inspections/photos';
import { maintenanceScope } from '@/modules/maintenance/queries';

const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(req: NextRequest): Promise<Response> {
  const blocked = guardMutation(req, 30 * MB);
  if (blocked) return blocked;
  const session = await getSession();
  if (!session) return Response.json({ error: 'Please sign in again' }, { status: 401 });
  const form = await req.formData();
  const target = String(form.get('target') ?? 'inspection');
  const files = form.getAll('files').filter((f): f is File => typeof f === 'object' && 'arrayBuffer' in f);
  if (!files.length) return Response.json({ error: 'No files received' }, { status: 400 });
  if (files.length > 12) return Response.json({ error: 'Upload up to 12 photos at a time' }, { status: 400 });

  // Normalise outside the transaction: sharp is the slow part.
  const photos: { name: string; photo: Awaited<ReturnType<typeof normalisePhoto>> }[] = [];
  const errors: string[] = [];
  for (const f of files) {
    try {
      photos.push({ name: f.name || 'photo.jpg', photo: await normalisePhoto(Buffer.from(await f.arrayBuffer()), f.name || 'photo') });
    } catch (e) {
      errors.push(e instanceof PhotoError ? e.message : `${f.name}: upload failed`);
    }
  }
  if (!photos.length) return Response.json({ error: errors[0] ?? 'Upload failed', errors }, { status: 400 });

  if (target === 'maintenance') {
    if (!can(session, 'maintenance', 'edit')) return Response.json({ error: 'You cannot edit maintenance requests' }, { status: 403 });
    const requestId = String(form.get('requestId') ?? '');
    if (!UUID.test(requestId)) return Response.json({ error: 'Missing request' }, { status: 400 });
    const out = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
      const [row] = await tx
        .select({ id: maintenanceRequests.id, mediaIds: maintenanceRequests.mediaIds })
        .from(maintenanceRequests)
        .where(and(eq(maintenanceRequests.id, requestId), isNull(maintenanceRequests.deletedAt), maintenanceScope(session, 'edit')))
        .for('update');
      if (!row) return null;
      const added: { mediaId: string; url: string }[] = [];
      for (const p of photos) added.push(await storePrivatePhoto(tx, { orgId: session.orgId, userId: session.userId, folder: 'maintenance', ownerId: row.id, ...p }));
      await tx.update(maintenanceRequests).set({ mediaIds: [...row.mediaIds, ...added.map((a) => a.mediaId)].slice(-30), updatedBy: session.userId }).where(eq(maintenanceRequests.id, row.id));
      return added;
    });
    if (!out) return Response.json({ error: 'Request not found, or you cannot edit it' }, { status: 404 });
    return Response.json({ photos: out, errors });
  }

  if (!can(session, 'leases', 'edit')) return Response.json({ error: 'You cannot edit inspections' }, { status: 403 });
  const inspectionId = String(form.get('inspectionId') ?? '');
  if (!UUID.test(inspectionId)) return Response.json({ error: 'Missing inspection' }, { status: 400 });
  const indexRaw = form.get('index');
  const meter = form.get('meter') ? String(form.get('meter')) : null;
  const index = indexRaw === null ? null : Number(indexRaw);
  if (meter === null && (index === null || !Number.isInteger(index) || index < 0)) return Response.json({ error: 'Pick the checklist item' }, { status: 400 });

  const out = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [row] = await tx
      .select({ id: inspections.id, checklist: inspections.checklist, meters: inspections.meterReadings, completedAt: inspections.completedAt })
      .from(inspections)
      .where(and(eq(inspections.id, inspectionId), isNull(inspections.deletedAt), inspectionScope(session, 'edit')))
      .for('update');
    if (!row) return { status: 404 as const, error: 'Inspection not found, or you cannot edit it' };
    if (row.completedAt) return { status: 409 as const, error: 'This inspection is completed. Reopen it to add photos.' };
    if (index !== null && !row.checklist[index]) return { status: 400 as const, error: 'That checklist item no longer exists' };
    const added: { mediaId: string; url: string }[] = [];
    for (const p of photos) added.push(await storePrivatePhoto(tx, { orgId: session.orgId, userId: session.userId, folder: 'inspections', ownerId: row.id, ...p }));
    if (meter !== null) {
      const meters = row.meters.some((m) => m.meter === meter) ? row.meters : [...row.meters, { meter, reading: 0 }];
      const next = meters.map((m) => (m.meter === meter ? { ...m, mediaId: added.at(-1)!.mediaId } : m));
      await tx.update(inspections).set({ meterReadings: next, updatedBy: session.userId }).where(eq(inspections.id, row.id));
    } else {
      const next = row.checklist.map((it, i) => (i === index ? { ...it, mediaIds: [...(it.mediaIds ?? []), ...added.map((a) => a.mediaId)].slice(-12) } : it));
      await tx.update(inspections).set({ checklist: next, updatedBy: session.userId }).where(eq(inspections.id, row.id));
    }
    return { status: 200 as const, photos: added };
  });
  if (out.status !== 200) return Response.json({ error: out.error }, { status: out.status });
  return Response.json({ photos: out.photos, errors });
}
