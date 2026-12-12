// Click-to-WhatsApp ad leads. Accepts the WhatsApp Cloud API webhook shape (entry[].changes[].value.messages[])
// signed with X-Hub-Signature-256. Only messages with an ad referral become leads; the WhatsApp inbox (M7)
// handles conversations and can forward its raw webhook here or call the same ingest pipeline directly.
import { isCtwa, verifyMetaSignature, type WaContact, type WaInboundMessage } from '@/integrations/ads';
import { accept, json, readRequest, secretFor, webhookOrg } from '@/modules/lead-sources/webhook';

// Node runtime (the default; route segment config is not allowed with cacheComponents).

interface WaValue {
  messages?: WaInboundMessage[];
  contacts?: WaContact[];
}

export async function POST(req: Request): Promise<Response> {
  const r = await readRequest(req);
  const org = await webhookOrg(r);
  if (!org) return json({ error: 'Unknown endpoint' }, 404);
  const { secret } = await secretFor(org.orgId, 'ctwa', 'META_APP_SECRET');
  if (!secret) return json({ error: 'Integration not connected' }, 403);
  if (!verifyMetaSignature(secret, r.raw, r.headers.get('x-hub-signature-256'))) return json({ error: 'Invalid signature' }, 401);
  const entries = (r.body as { entry?: { changes?: { value?: WaValue }[] }[] } | null)?.entry ?? [];
  const items = [];
  for (const e of entries) {
    for (const c of e.changes ?? []) {
      const v = c.value ?? {};
      for (const m of v.messages ?? []) {
        if (!isCtwa(m)) continue;
        const contact = v.contacts?.find((x) => x.wa_id === m.from) ?? v.contacts?.[0];
        items.push({ eventType: 'ctwa_message', key: `msg:${m.id}`, payload: { kind: 'ctwa' as const, message: m, contact } });
      }
    }
  }
  const res = await accept(org, 'ctwa', items, r);
  return json({ ok: true, events: res });
}
