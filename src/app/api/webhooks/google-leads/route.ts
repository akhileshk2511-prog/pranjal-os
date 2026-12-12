// Google Ads lead form webhook. The body carries google_key (the key typed into the form's webhook setup).
// Records one event per lead_id (idempotent), answers 200 at once and captures the lead after the response.
import { verifyGoogleKey, type GoogleLeadWebhook } from '@/integrations/ads';
import { bodyHash } from '@/modules/lead-sources/normalize';
import { accept, json, readRequest, secretFor, webhookOrg } from '@/modules/lead-sources/webhook';

// Node runtime (the default; route segment config is not allowed with cacheComponents).

export async function POST(req: Request): Promise<Response> {
  const r = await readRequest(req);
  const org = await webhookOrg(r);
  if (!org) return json({ error: 'Unknown endpoint' }, 404);
  const body = r.body as GoogleLeadWebhook | null;
  const { secret } = await secretFor(org.orgId, 'google', 'GOOGLE_LEAD_FORM_KEY');
  if (!secret) return json({ error: 'Integration not connected' }, 403);
  if (!body || !verifyGoogleKey(secret, body.google_key)) return json({ error: 'Invalid google_key' }, 401);
  // Never store the shared key with the event.
  const [res] = await accept(org, 'google', [{ eventType: body.is_test ? 'lead_test' : 'lead', key: body.lead_id ? `lead:${body.lead_id}` : bodyHash(r.raw), payload: { kind: 'google', body: { ...body, google_key: '' } } }], r);
  return json({ ok: true, eventId: res!.eventId, duplicate: res!.duplicate });
}
