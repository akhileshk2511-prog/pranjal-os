// POST /api/v1/forms/{formKey}: submissions from the embeddable form snippet (/embed/form.js). No API key: the
// form key identifies the campaign channel, the Origin must be on that channel's allowlist, a honeypot field
// catches bots, and submissions are rate limited per IP and per phone.
import { and, eq, isNull } from 'drizzle-orm';
import { ownerDb } from '@/db/client';
import { campaignChannels, campaigns } from '@/db/schema';
import { apiError, clientIp } from '@/modules/api-keys/auth';
import { captureLead } from '@/modules/leads/capture';
import { rateLimit } from '@/lib/rate-limit';
import { fieldErrors, formBody, touchFrom } from '../../_lib/schemas';

const CONSENT_TEXT = 'I agree to be contacted about this enquiry by call, WhatsApp, SMS or email.';

interface FormChannel {
  orgId: string;
  campaignId: string;
  campaignStatus: string;
  allowedOrigins: string[];
}

async function lookup(formKey: string): Promise<FormChannel | null> {
  if (!/^fk_[A-Za-z0-9_-]{8,40}$/.test(formKey)) return null;
  const [r] = await ownerDb()
    .select({ orgId: campaignChannels.organisationId, campaignId: campaignChannels.campaignId, config: campaignChannels.config, status: campaigns.status })
    .from(campaignChannels)
    .innerJoin(campaigns, eq(campaigns.id, campaignChannels.campaignId))
    .where(and(eq(campaignChannels.externalRef, formKey), eq(campaignChannels.isActive, true), isNull(campaignChannels.deletedAt), isNull(campaigns.deletedAt)))
    .limit(1);
  if (!r) return null;
  const origins = (r.config as { allowedOrigins?: unknown }).allowedOrigins;
  return { orgId: r.orgId, campaignId: r.campaignId, campaignStatus: r.status, allowedOrigins: Array.isArray(origins) ? origins.filter((o): o is string => typeof o === 'string') : [] };
}

function originAllowed(req: Request, origin: string | null, allowed: string[]): boolean {
  if (!origin) return false;
  // Only listed origins, plus this app's own origin (the preview inside the CRM).
  return allowed.includes(origin) || origin === new URL(req.url).origin;
}

function cors(origin: string | null): Record<string, string> {
  return origin
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600', 'Access-Control-Allow-Private-Network': 'true', Vary: 'Origin' }
    : {};
}

export async function OPTIONS(req: Request, ctx: { params: Promise<{ formKey: string }> }): Promise<Response> {
  const { formKey } = await ctx.params;
  const origin = req.headers.get('origin');
  const ch = await lookup(formKey);
  if (!ch || !originAllowed(req, origin, ch.allowedOrigins)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: cors(origin) });
}

export async function POST(req: Request, ctx: { params: Promise<{ formKey: string }> }): Promise<Response> {
  const { formKey } = await ctx.params;
  const origin = req.headers.get('origin');
  const ch = await lookup(formKey);
  if (!ch) return apiError(404, 'not_found', 'This form is not active');
  if (!originAllowed(req, origin, ch.allowedOrigins)) return apiError(403, 'origin_not_allowed', 'This website is not allowed to post to this form');
  const headers = cors(origin);
  if (ch.campaignStatus === 'ended' || ch.campaignStatus === 'paused') {
    return apiError(410, 'campaign_closed', 'This campaign is not taking enquiries right now', undefined, headers);
  }

  const json: unknown = await req.json().catch(() => null);
  // Honeypot: pretend success so bots learn nothing.
  if (json && typeof json === 'object' && typeof (json as { company_website?: unknown }).company_website === 'string' && (json as { company_website: string }).company_website) {
    return Response.json({ ok: true, message: 'Thank you. We will call you shortly.' }, { headers });
  }
  const parsed = formBody.safeParse(json);
  if (!parsed.success) return apiError(422, 'invalid_body', 'Please check the highlighted fields', { fields: fieldErrors(parsed.error) }, headers);
  const b = parsed.data;

  const ip = clientIp(req) ?? 'unknown';
  const phoneKey = b.phone.replace(/\D/g, '').slice(-10);
  const byIp = await rateLimit(`form-ip:${ip}`, 8, 10 * 60_000);
  const byPhone = await rateLimit(`form-phone:${phoneKey}`, 4, 10 * 60_000);
  if (!byIp.ok || !byPhone.ok) {
    const retry = Math.max(byIp.retryAfter, byPhone.retryAfter);
    return apiError(429, 'rate_limited', 'Too many requests. Please try again later.', { retryAfter: retry }, { ...headers, 'Retry-After': String(retry) });
  }

  const touch = touchFrom(b);
  const res = await captureLead({
    orgId: ch.orgId,
    source: 'website_embed',
    sourceDetail: origin ?? undefined,
    kind: 'enquiry',
    name: b.name,
    phone: b.phone,
    email: b.email || undefined,
    message: b.message,
    campaignId: ch.campaignId,
    utm: touch,
    lastTouch: touch,
    landingPage: b.page_url,
    referrer: b.referrer,
    ip: ip === 'unknown' ? undefined : ip,
    userAgent: req.headers.get('user-agent')?.slice(0, 500) ?? undefined,
    consentSource: `embed_form:${formKey}`,
    consent: { purposes: ['data_processing', 'transactional', 'calls'], text: CONSENT_TEXT, pageUrl: b.page_url, noticeVersion: 'embed-v1' },
  });
  return Response.json({ ok: true, message: 'Thank you. We will call you shortly.', lead_code: res.leadCode }, { status: 201, headers });
}
