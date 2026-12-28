// WhatsApp webhook (Meta Cloud API shape; BSPs pick their parser with ?provider=gupshup|interakt|aisensy|wati|gallabox).
// GET: Meta's subscription challenge. POST: messages, delivery and read receipts, and CTWA referrals.
// Verified with X-Hub-Signature-256 against the app secret saved in Settings, WhatsApp, then META_APP_SECRET (live)
// or the per-org secret on the click-to-WhatsApp integration account. Events are processed right after the 200
// goes back; a failure is handed to the worker queue (whatsapp.event) to retry.
import { after } from 'next/server';
import { isWaProviderKey, parseCloudWebhook, parseTemplateUpdates, verifyHubSignature, whatsapp, type WaEvent, type WaTemplateUpdate, type WhatsAppProviderKey } from '@/integrations/whatsapp';
import { enqueue } from '@/lib/jobs';
import { json, readRequest, secretFor, webhookOrg } from '@/modules/lead-sources/webhook';
import { processWhatsAppEvent } from '@/modules/messaging/processor';
import { applyTemplateUpdates } from '@/modules/templates/meta-sync';
import { waConnectionFor, webhookVerifyToken } from '@/modules/whatsapp/connection';

export async function GET(req: Request): Promise<Response> {
  const u = new URL(req.url);
  const mode = u.searchParams.get('hub.mode');
  const token = u.searchParams.get('hub.verify_token');
  const challenge = u.searchParams.get('hub.challenge') ?? '';
  if (mode !== 'subscribe' || !token) return json({ error: 'Bad request' }, 400);
  const r = await readRequest(req);
  const org = await webhookOrg(r);
  if (!org) return json({ error: 'Unknown endpoint' }, 404);
  const { verifyToken } = await secretFor(org.orgId, 'ctwa', 'META_APP_SECRET');
  if (token !== webhookVerifyToken(org.orgId) && (!verifyToken || token !== verifyToken)) return json({ error: 'Verify token mismatch' }, 403);
  return new Response(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
}

export async function POST(req: Request): Promise<Response> {
  const r = await readRequest(req);
  const org = await webhookOrg(r);
  if (!org) return json({ error: 'Unknown endpoint' }, 404);
  const simulated = r.headers.get('x-pranjal-simulated') === '1';
  const p = r.url.searchParams.get('provider') ?? 'meta_cloud';
  const provider: WhatsAppProviderKey = isWaProviderKey(p) ? p : 'meta_cloud';

  let events: WaEvent[];
  let templates: WaTemplateUpdate[] = [];
  if (provider === 'meta_cloud' || provider === 'mock') {
    const { secret } = await secretFor(org.orgId, 'ctwa', 'META_APP_SECRET');
    const conn = await waConnectionFor(org.orgId);
    const secrets = [conn?.appSecret, secret].filter((s): s is string => !!s);
    if (!secrets.length) return json({ error: 'Integration not connected' }, 403);
    const signature = r.headers.get('x-hub-signature-256');
    if (!secrets.some((s) => verifyHubSignature(s, r.raw, signature))) return json({ error: 'Invalid signature' }, 401);
    // Simulated pushes (Playground, tests) are tagged mock so their ids never collide with real ones.
    events = parseCloudWebhook(r.body, simulated ? 'mock' : provider, org.orgId);
    // One Meta app can serve several numbers. Keep only what is meant for ours.
    if (conn && !simulated) events = events.filter((e) => !e.phoneNumberId || e.phoneNumberId === conn.phoneNumberId);
    templates = parseTemplateUpdates(r.body);
  } else {
    const parsed = await whatsapp(provider).parseWebhook({ headers: r.headers, body: r.raw, query: r.url.searchParams });
    if (parsed.response && parsed.response.status >= 400) return new Response(parsed.response.body, { status: parsed.response.status, headers: { 'content-type': parsed.response.contentType } });
    events = parsed.events.map((e) => ({ ...e, orgId: org.orgId }));
  }

  after(async () => {
    if (templates.length) await applyTemplateUpdates(org.orgId, templates).catch((err: unknown) => console.error('[whatsapp] template update failed', err));
    for (const e of events) {
      try {
        await processWhatsAppEvent(e, org.orgId, { simulated });
      } catch {
        await enqueue('whatsapp.event', { event: { ...e, orgId: org.orgId }, attempt: 1 }, { startAfter: 1, retryLimit: 0 }).catch((err: unknown) =>
          console.error('[whatsapp] could not queue a retry', err),
        );
      }
    }
  });
  return json({ ok: true, received: events.length, messages: events.filter((e) => e.type === 'message').length, statuses: events.filter((e) => e.type === 'status').length });
}
