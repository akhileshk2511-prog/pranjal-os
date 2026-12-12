// POST /api/realtime/presence { topic: "presence:board:{id}", action: "join" | "leave", connectionId }
import { guardMutation } from '@/lib/security/request-guard';
import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { isTopic, presenceStore } from '@/integrations/realtime';

const Body = z.object({
  topic: z.string().refine(isTopic).refine((t) => t.startsWith('presence:')),
  action: z.enum(['join', 'leave']),
  connectionId: z.string().min(8).max(64),
});

export async function POST(req: Request): Promise<Response> {
  const blocked = guardMutation(req, 16 * 1024);
  if (blocked) return blocked;
  const session = await getSession();
  if (!session) return new Response('Unauthorised', { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid body' }, { status: 400 });
  const { topic, action, connectionId } = parsed.data;
  if (!isTopic(topic)) return Response.json({ error: 'Invalid topic' }, { status: 400 });
  const store = presenceStore();
  const members =
    action === 'join'
      ? store.join(topic, {
          connectionId,
          userId: session.userId,
          name: session.fullName,
          avatarUrl: session.avatarUrl,
          joinedAt: Date.now(),
        })
      : store.leave(topic, connectionId);
  return Response.json({ members });
}
