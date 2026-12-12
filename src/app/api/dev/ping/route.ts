// Dev only. POST /api/dev/ping enqueues `system.ping`; the worker answers with a `toast` event on user:{id}.
// The shell shows it through useRealtime(`user:${session.userId}`, ...) and Sonner.
import { getSession } from '@/lib/auth';
import { enqueue } from '@/lib/jobs';
import { devToolsEnabled } from '@/lib/dev-tools';

export async function POST(): Promise<Response> {
  if (!devToolsEnabled()) return new Response('Not found', { status: 404 });
  const session = await getSession();
  if (!session) return new Response('Unauthorised', { status: 401 });
  const jobId = await enqueue('system.ping', { orgId: session.orgId, userId: session.userId, sentAt: Date.now() });
  return Response.json({ jobId });
}
