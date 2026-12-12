// Inbound lead email (from the mail provider's inbound parse webhook, or the mock inbox).
// Body: { to, from, subject, text, messageId? }. The tracking address in "to" picks the org and campaign;
// the sender or subject picks the portal template. Auth: x-api-key equal to the org's email integration secret.
import { emailIdempotencyKey, type InboundEmail } from '@/integrations/inbound-email';
import { resolveCampaignByTrackingEmail } from '@/modules/campaigns/resolve';
import { accept, json, readRequest, secretFor, webhookOrg } from '@/modules/lead-sources/webhook';
import { safeEqualStr } from '@/modules/lead-sources/secrets';

// Node runtime (the default; route segment config is not allowed with cacheComponents).

export async function POST(req: Request): Promise<Response> {
  const r = await readRequest(req);
  const b = r.body as Partial<InboundEmail> | null;
  if (!b || typeof b.to !== 'string' || typeof b.from !== 'string' || typeof b.text !== 'string') return json({ error: 'Expected { to, from, subject, text }' }, 400);
  const email: InboundEmail = { to: b.to, from: b.from, subject: typeof b.subject === 'string' ? b.subject : '', text: b.text, messageId: typeof b.messageId === 'string' ? b.messageId : undefined };
  const match = await resolveCampaignByTrackingEmail(email.to);
  const org = match ? { orgId: match.orgId, endpointId: null, campaignId: match.campaignId } : await webhookOrg(r);
  if (!org) return json({ error: 'Unknown endpoint' }, 404);
  const { secret } = await secretFor(org.orgId, 'email', 'INBOUND_EMAIL_KEY');
  if (!secret) return json({ error: 'Integration not connected' }, 403);
  if (!safeEqualStr(secret, r.headers.get('x-api-key') ?? r.url.searchParams.get('token') ?? '')) return json({ error: 'Invalid key' }, 401);
  const [res] = await accept(
    org,
    'email',
    [{ eventType: 'email', key: emailIdempotencyKey(email), payload: { kind: 'email', email, ctx: { campaignId: match?.campaignId ?? null, sourceKey: match?.sourceKey ?? null, trackingEmailId: match?.trackingEmailId ?? null } } }],
    r,
  );
  return json({ ok: true, eventId: res!.eventId, duplicate: res!.duplicate });
}
