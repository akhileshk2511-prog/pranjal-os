// Dev only: recent server timings for the perf panel. GET /api/dev/perf?since=<ms>
import { connection, type NextRequest } from 'next/server';
import { recentTimings } from '@/lib/perf/server';

export async function GET(req: NextRequest): Promise<Response> {
  await connection();
  if (process.env.NODE_ENV === 'production') return new Response('Not found', { status: 404 });
  const since = Number(req.nextUrl.searchParams.get('since') ?? 0) || 0;
  return Response.json({ timings: recentTimings(since) }, { headers: { 'Cache-Control': 'no-store' } });
}
