// Local disk storage: ./storage/<bucket>/<key>, served by /api/media/<bucket>/<key>.
// Private buckets need a signed token (HMAC of bucket, key and expiry) checked by the route handler.
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import type { Bucket, PutOptions, StorageAdapter, StoredObject } from './types';

const ROOT = join(process.cwd(), process.env.STORAGE_DIR ?? 'storage');

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif',
  pdf: 'application/pdf', mp4: 'video/mp4', svg: 'image/svg+xml', json: 'application/json',
  '3gp': 'video/3gpp', ogg: 'audio/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', amr: 'audio/amr', txt: 'text/plain; charset=utf-8',
};

export function safePath(bucket: string, key: string): string {
  if (!/^[a-z-]+$/.test(bucket)) throw new Error('Bad bucket');
  const p = normalize(join(ROOT, bucket, key));
  if (!p.startsWith(join(ROOT, bucket) + sep)) throw new Error('Bad key');
  return p;
}

function secret(): string {
  return process.env.AUTH_SECRET ?? 'dev-only-storage-secret';
}

export function signKey(bucket: string, key: string, exp: number): string {
  return createHmac('sha256', secret()).update(`${bucket}/${key}:${exp}`).digest('base64url');
}

export function verifySignature(bucket: string, key: string, exp: number, sig: string): boolean {
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  const want = Buffer.from(signKey(bucket, key, exp));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const localStorage: StorageAdapter = {
  name: 'local',
  async put(bucket: Bucket, key: string, body: Buffer, opts: PutOptions): Promise<StoredObject> {
    const p = safePath(bucket, key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
    return { bucket, key, size: body.length, contentType: opts.contentType };
  },
  async get(bucket, key) {
    try {
      const body = await readFile(safePath(bucket, key));
      const ext = key.split('.').pop()?.toLowerCase() ?? '';
      return { body, contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream' };
    } catch {
      return null;
    }
  },
  async delete(bucket, key) {
    await rm(safePath(bucket, key), { force: true });
  },
  url(bucket, key, opts) {
    const path = `/api/media/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
    if (bucket === 'public-media') return path;
    const exp = Math.floor(Date.now() / 1000) + (opts?.expiresInSeconds ?? 300);
    return `${path}?exp=${exp}&sig=${signKey(bucket, key, exp)}`;
  },
};
