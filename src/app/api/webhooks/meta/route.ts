// Meta Lead Ads webhook (Page subscription, field "leadgen").
// GET answers the subscription handshake. POST verifies X-Hub-Signature-256, records one event per leadgen id
// (idempotent), answers 200 at once and fetches and captures each lead after the response.
import { verifyMetaSignature } from '@/integrations/ads';
import { metaChanges } from '@/modules/lead-sources/normalize';
import { accept, json, readRequest, secretFor, webhookOrg } from '@/modules/lead-sources/webhook';

// Node runtime (the default; route segment config is not allowed with cacheComponents).

export async function GET(req: Request): Promise<Response> {
  const r = await readRequest(req);
  const q = r.url.searchParams;
  if (q.get('hub.mode') !== 'subscribe') return json({ error: 'Bad request' }, 400);
  const org = await webhookOrg(r);
  if (!org) return json({ error: 'Unknown endpoint' }, 404);
  const { verifyToken } = await secretFor(org.orgId, 'meta');
  const expected = process.env.LIVE_MODE === 'true' && process.env.META_VERIFY_TOKEN ? process.env.META_VERIFY_TOKEN : verifyToken;
  if (!expected || q.get('hub.verify_token') !== expected) return json({ error: 'Verify token mismatch' }, 403);
  return new Response(q.get('hub.challenge') ?? '', { status: 200, headers: { 'content-type': 'text/plain' } });
}

export async function POST(req: Request): Promise<Response> {
  const r = await readRequest(req);
  const org = await webhookOrg(r);
  if (!org) return json({ error: 'Unknown endpoint' }, 404);
  const { secret } = await secretFor(org.orgId, 'meta', 'META_APP_SECRET');
  if (!secret) return json({ error: 'Integration not connected' }, 403);
  if (!verifyMetaSignature(secret, r.raw, r.headers.get('x-hub-signature-256'))) return json({ error: 'Invalid signature' }, 401);
  const changes = metaChanges(r.body);
  const res = await accept(org, 'meta', changes.map((c) => ({ eventType: 'leadgen', key: `leadgen:${c.leadgen_id}`, payload: { kind: 'meta', change: c } })), r);
  return json({ ok: true, events: res });
}
