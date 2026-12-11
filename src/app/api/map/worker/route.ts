// GET /api/map/worker: serves MapLibre's web worker from node_modules. Bundlers rewrite import.meta.url,
// so MapLibre cannot find its worker next to the bundled chunk; the map points setWorkerUrl here instead.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

let cached: Buffer | null = null;

export async function GET(): Promise<Response> {
  try {
    cached ??= await readFile(path.join(process.cwd(), 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'));
  } catch {
    return new Response('Map worker not found', { status: 404 });
  }
  return new Response(new Uint8Array(cached), {
    headers: {
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
    },
  });
}
