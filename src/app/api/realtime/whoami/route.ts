// GET /api/realtime/whoami: the topics the current session may subscribe to (used by clients and tests).
import { getSession } from '@/lib/auth';

export async function GET(): Promise<Response> {
  const session = await getSession();
  if (!session) return new Response('Unauthorised', { status: 401 });
  return Response.json(
    { userId: session.userId, orgId: session.orgId, topics: [`user:${session.userId}`, `org:${session.orgId}`] },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
