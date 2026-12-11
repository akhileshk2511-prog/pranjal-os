// GET /api/media/<bucket>/<key>: serves files from the local storage adapter.
// public-media: immutable, cacheable. Private buckets: require a valid signature from storage().url().
import type { NextRequest } from 'next/server';
import { storage } from '@/integrations/storage';
import { verifySignature } from '@/integrations/storage/local';

const BUCKETS = new Set(['public-media', 'private-docs', 'recordings']);

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params;
  const [bucket, ...rest] = path;
  if (!bucket || !BUCKETS.has(bucket) || rest.length === 0) return new Response('Not found', { status: 404 });
  const key = rest.map(decodeURIComponent).join('/');
  if (key.includes('..')) return new Response('Not found', { status: 404 });
  if (bucket !== 'public-media') {
    const exp = Number(req.nextUrl.searchParams.get('exp'));
    const sig = req.nextUrl.searchParams.get('sig') ?? '';
    if (!verifySignature(bucket, key, exp, sig)) return new Response('Link expired', { status: 403 });
  }
  const obj = await storage().get(bucket as 'public-media', key);
  if (!obj) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(obj.body), {
    headers: {
      'content-type': obj.contentType,
      'content-length': String(obj.body.length),
      'cache-control': bucket === 'public-media' ? 'public, max-age=31536000, immutable' : 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
