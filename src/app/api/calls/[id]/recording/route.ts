// GET /api/calls/{id}/recording: streams a call recording to a signed-in user allowed to view the call.
// Stable URL for the timeline (no expiring links in activity meta). Mock recordings with no stored file are
// generated on the fly, so seeded calls play without files on disk.
import { and, eq, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { callRecordings, calls, media } from '@/db/schema';
import { telephony, toneWav } from '@/integrations/telephony';
import { storage } from '@/integrations/storage';
import { getSession } from '@/lib/auth';
import { can, scopeWhere } from '@/lib/rbac';


export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const session = await getSession();
  if (!session) return new Response('Sign in required', { status: 401 });
  if (!can(session, 'calls', 'view')) return new Response('Forbidden', { status: 403 });
  const rec = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const scoped = scopeWhere(session, 'calls', 'view', calls.userId);
    const [r] = await tx
      .select({ provider: calls.provider, providerUrl: callRecordings.providerUrl, bucket: media.bucket, key: media.storageKey, seconds: callRecordings.durationSeconds })
      .from(callRecordings)
      .innerJoin(calls, eq(calls.id, callRecordings.callId))
      .leftJoin(media, eq(media.id, callRecordings.mediaId))
      .where(and(eq(callRecordings.callId, id), isNull(calls.deletedAt), scoped ?? sql`true`))
      .limit(1);
    return r ?? null;
  });
  if (!rec) return new Response('Not found', { status: 404 });

  let body: Buffer | null = null;
  let type = 'audio/wav';
  if (rec.key && rec.bucket === 'recordings') {
    const obj = await storage().get('recordings', rec.key);
    if (obj) {
      body = obj.body;
      // The local disk adapter does not keep content types; recordings are WAV (mock) or MP3 (providers).
      type = obj.contentType.startsWith('audio/') ? obj.contentType : rec.key.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg';
    }
  }
  if (!body && rec.providerUrl?.startsWith('mock://')) {
    body = toneWav(Math.min(12, Math.max(2, (rec.seconds ?? 20) / 10)), id.charCodeAt(0) * 7919);
  } else if (!body && rec.providerUrl) {
    try {
      const f = await telephony(rec.provider).fetchRecording(rec.providerUrl);
      body = f.body;
      type = f.contentType;
    } catch {
      return new Response('Recording unavailable', { status: 502 });
    }
  }
  if (!body) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: { 'content-type': type, 'content-length': String(body.length), 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'accept-ranges': 'none' },
  });
}
