// SSE stream. GET /api/realtime?topics=org:{orgId},user:{userId}
// Auth: staff session. A user may subscribe to their own user topic, their org topics, lead/presence topics
// (record-level checks for lead topics arrive with M4). Supports Last-Event-ID replay and 20 s heartbeats.
import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth';
import { ensureListening, subscribe } from '@/integrations/realtime/sse';
import { isTopic, type RealtimeEvent, type Topic } from '@/integrations/realtime';

const HEARTBEAT_MS = 20_000;

function allowed(topic: Topic, orgId: string, userId: string): boolean {
  if (topic.startsWith('user:')) return topic === `user:${userId}`;
  if (topic.startsWith('org:')) return topic === `org:${orgId}` || topic.startsWith(`org:${orgId}:`);
  if (topic.startsWith('lead:') || topic.startsWith('presence:')) return true;
  return false;
}

export async function GET(req: NextRequest): Promise<Response> {
  const session = await getSession();
  if (!session) return new Response('Unauthorised', { status: 401 });

  const requested = (req.nextUrl.searchParams.get('topics') ?? `user:${session.userId}`)
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const topics: Topic[] = [];
  for (const t of requested) {
    if (!isTopic(t) || !allowed(t, session.orgId, session.userId)) {
      return new Response(`Topic not allowed: ${t}`, { status: 403 });
    }
    topics.push(t);
  }

  await ensureListening();
  const lastEventId = req.headers.get('last-event-id') ?? req.nextUrl.searchParams.get('lastEventId');
  const encoder = new TextEncoder();
  const connectionId = randomUUID();
  let cleanup = (): void => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (chunk: string): void => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      write(`retry: 2000\nevent: ready\ndata: ${JSON.stringify({ connectionId, topics })}\n\n`);
      const unsubscribe = subscribe(
        topics,
        (e: RealtimeEvent) => write(`id: ${e.id}\nevent: message\ndata: ${JSON.stringify(e)}\n\n`),
        lastEventId,
      );
      const hb = setInterval(() => write(`: hb ${Date.now()}\n\n`), HEARTBEAT_MS);
      cleanup = () => {
        clearInterval(hb);
        unsubscribe();
      };
      req.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
