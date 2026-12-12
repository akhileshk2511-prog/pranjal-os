// Shared plumbing for the provider webhook routes in src/app/api/webhooks/**: raw body, org, verification,
// idempotent recording and fast acknowledgement. Each route only says how to verify and split its payload.
import 'server-only';
import { after } from 'next/server';
import { siteOrgId } from '@/modules/site/org';
import { providerSecret, recordEvent, resolveWebhookOrg, scheduleProcessing, type WebhookOrg } from './ingest';
import type { StoredPayload } from './normalize';
import type { ProviderKey } from './providers';
import { liveMode } from './accounts';

export interface RawRequest {
  raw: string;
  body: unknown;
  url: URL;
  headers: Headers;
}

export async function readRequest(req: Request): Promise<RawRequest> {
  const raw = await req.text();
  const url = new URL(req.url);
  let body: unknown = null;
  const ct = req.headers.get('content-type') ?? '';
  if (ct.includes('application/x-www-form-urlencoded')) body = Object.fromEntries(new URLSearchParams(raw));
  else {
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = null;
    }
  }
  return { raw, body, url, headers: req.headers };
}

export const json = (data: unknown, status = 200): Response => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function webhookOrg(r: RawRequest): Promise<WebhookOrg | null> {
  return resolveWebhookOrg(r.url.searchParams.get('k'), siteOrgId);
}

/**
 * Secret used to verify a provider's pushes. Live mode with the provider's env key set uses that key;
 * otherwise the per-org secret stored on the integration account (created automatically in mock mode).
 */
export async function secretFor(orgId: string, provider: ProviderKey, liveEnvKey?: string): Promise<{ secret: string | null; verifyToken: string | null }> {
  const s = await providerSecret(orgId, provider);
  if (liveMode() && liveEnvKey && process.env[liveEnvKey]) return { secret: process.env[liveEnvKey]!, verifyToken: s.verifyToken };
  return s;
}

export interface Accepted {
  eventId: string;
  duplicate: boolean;
}

/** Record each event (idempotent) and hand new ones to the pipeline after the response is sent. */
export async function accept(
  org: WebhookOrg,
  provider: ProviderKey,
  items: { eventType: string; key: string; payload: StoredPayload }[],
  r: RawRequest,
): Promise<Accepted[]> {
  const isSimulated = r.headers.get('x-pranjal-simulated') === '1';
  const out: Accepted[] = [];
  for (const it of items) {
    const payload: StoredPayload = { ...it.payload, ctx: { ...it.payload.ctx, campaignId: it.payload.ctx?.campaignId ?? org.campaignId } };
    const rec = await recordEvent({ orgId: org.orgId, provider, eventType: it.eventType, idempotencyKey: it.key, payload, endpointId: org.endpointId, isSimulated });
    out.push({ eventId: rec.id, duplicate: rec.duplicate });
    if (!rec.duplicate) await scheduleProcessing(org.orgId, rec.id, provider, (fn) => after(fn));
  }
  return out;
}
