// POST /api/webhooks/portals/{portal}[?k=endpoint-slug][&token=...]
// Lead push from 99acres, MagicBricks, Housing.com, NoBroker, Square Yards, Makaan, CommonFloor, Sulekha, Quikr.
// Verifies the shared token or HMAC, records the event idempotently by the portal's lead id, answers 200 at once
// and creates the lead right after the response.
import { PORTAL_SPECS, isPortalKey, pick } from '@/integrations/portals';
import { bodyHash } from '@/modules/lead-sources/normalize';
import { verifyPush } from '@/integrations/portals';
import { accept, json, readRequest, secretFor, webhookOrg } from '@/modules/lead-sources/webhook';

// Node runtime (the default; route segment config is not allowed with cacheComponents).

export async function POST(req: Request, ctx: { params: Promise<{ portal: string }> }): Promise<Response> {
  const { portal } = await ctx.params;
  if (!isPortalKey(portal)) return json({ error: 'Unknown portal' }, 404);
  const spec = PORTAL_SPECS[portal];
  const r = await readRequest(req);
  const org = await webhookOrg(r);
  if (!org) return json({ error: 'Unknown endpoint' }, 404);
  const { secret } = await secretFor(org.orgId, portal);
  if (!secret) return json({ error: 'Integration not connected' }, 403);
  const ok = verifyPush({ mode: spec.verify, secret, rawBody: r.raw, headerValue: r.headers.get(spec.header), queryToken: r.url.searchParams.get('token') });
  if (!ok) return json({ error: 'Invalid signature' }, 401);
  if (!r.body || typeof r.body !== 'object') return json({ error: 'Body must be JSON or form encoded' }, 400);
  const id = pick(r.body, spec.paths.id);
  const [res] = await accept(org, portal, [{ eventType: 'lead', key: id ? `id:${id}` : bodyHash(r.raw), payload: { kind: 'portal', body: r.body } }], r);
  return json({ ok: true, eventId: res!.eventId, duplicate: res!.duplicate });
}
