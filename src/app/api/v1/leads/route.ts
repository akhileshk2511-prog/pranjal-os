// POST /api/v1/leads: create (or de-duplicate) a lead through captureLead, attributed to a campaign by utm_campaign.
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { campaigns, leads, listings } from '@/db/schema';
import { apiError, auditApi, authenticateApi } from '@/modules/api-keys/auth';
import { captureLead } from '@/modules/leads/capture';
import { createLeadBody, fieldErrors, touchFrom } from '../_lib/schemas';

export async function POST(req: Request): Promise<Response> {
  const auth = await authenticateApi(req, 'leads:write');
  if (!auth.ok) return auth.response;
  const { principal, headers } = auth;

  const json: unknown = await req.json().catch(() => null);
  const parsed = createLeadBody.safeParse(json);
  if (!parsed.success) return apiError(422, 'invalid_body', 'Check the highlighted fields', { fields: fieldErrors(parsed.error) }, headers);
  const b = parsed.data;

  let listingId: string | undefined;
  if (b.listing_code) {
    const [l] = await withOrg({ orgId: principal.orgId }, (tx) =>
      tx.select({ id: listings.id }).from(listings).where(and(eq(listings.code, b.listing_code!.toUpperCase()), isNull(listings.deletedAt))).limit(1),
    );
    if (!l) return apiError(422, 'invalid_body', 'Unknown listing_code', { fields: { listing_code: 'No listing with this code' } }, headers);
    listingId = l.id;
  }

  const touch = touchFrom(b);
  const res = await captureLead({
    orgId: principal.orgId,
    source: b.source,
    sourceDetail: b.source_detail ?? `API key ${principal.name}`,
    kind: 'enquiry',
    listingId,
    name: b.name,
    phone: b.phone,
    email: b.email,
    message: b.message,
    intent: b.intent,
    utm: touch,
    lastTouch: touch,
    landingPage: b.landing_page,
    referrer: b.referrer,
    externalId: b.external_id,
    userAgent: req.headers.get('user-agent')?.slice(0, 500) ?? undefined,
    consentSource: `api:${principal.keyId}`,
    consent: { purposes: b.consent.purposes, text: b.consent.text, noticeVersion: 'api-v1' },
  });

  const campaignCode = await withOrg({ orgId: principal.orgId }, async (tx) => {
    const [r] = await tx
      .select({ code: campaigns.code })
      .from(leads)
      .leftJoin(campaigns, eq(campaigns.id, leads.campaignId))
      .where(eq(leads.id, res.leadId))
      .limit(1);
    return r?.code ?? null;
  });

  await auditApi(principal, { action: 'create', entityType: 'leads', entityId: res.leadId, summary: `API key ${principal.name} posted lead ${res.leadCode}`, req });
  return Response.json(
    { lead_code: res.leadCode, lead_id: res.leadId, is_new: res.isNew, re_engaged: res.reEngaged, owner_assigned: !!res.ownerUserId, campaign_code: campaignCode },
    { status: res.isNew ? 201 : 200, headers },
  );
}

