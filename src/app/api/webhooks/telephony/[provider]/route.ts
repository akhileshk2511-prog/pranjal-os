// Telephony provider webhooks: POST /api/webhooks/telephony/{provider}. The adapter verifies and normalises the
// payload; each event is queued on `telephony.event` (same processor as the mock) and we answer at once.
import { isProviderKey, telephony } from '@/integrations/telephony';
import { enqueue } from '@/lib/jobs';


function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }): Promise<Response> {
  const { provider } = await ctx.params;
  if (!isProviderKey(provider)) return json({ error: 'Unknown provider' }, 404);
  const url = new URL(req.url);
  const body = await req.text();
  let parsed;
  try {
    parsed = await telephony(provider).parseWebhook({ headers: req.headers, body, query: url.searchParams });
  } catch {
    return json({ error: 'Invalid signature or payload' }, 401);
  }
  for (const event of parsed.events) {
    if (!event.providerCallId) continue;
    await enqueue('telephony.event', { event }, { retryLimit: 3, retryDelay: 2, singletonKey: `${provider}:${event.providerCallId}:${event.type}`, singletonSeconds: 300 });
  }
  return parsed.response ? new Response(parsed.response.body, { status: parsed.response.status, headers: { 'content-type': parsed.response.contentType } }) : json({ ok: true, events: parsed.events.length });
}
