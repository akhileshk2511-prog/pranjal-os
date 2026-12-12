// GET /api/v1/leads/{code}: status of a lead created earlier. The phone is masked; the read is audited.
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { campaigns, contacts, leads, leadSources, stages, users } from '@/db/schema';
import { apiError, auditApi, authenticateApi } from '@/modules/api-keys/auth';

function maskPhone(p: string | null): string | null {
  if (!p) return null;
  const d = p.replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 2)}XXX XX${d.slice(7)}` : null;
}

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }): Promise<Response> {
  const auth = await authenticateApi(req, 'leads:read');
  if (!auth.ok) return auth.response;
  const { principal, headers } = auth;
  const { code } = await ctx.params;
  if (!/^[A-Z]{1,3}-?\d{1,10}$/i.test(code)) return apiError(404, 'not_found', 'No lead with this code', undefined, headers);

  const row = await withOrg({ orgId: principal.orgId }, async (tx) => {
    const [r] = await tx
      .select({
        id: leads.id, code: leads.code, status: leads.status, stage: stages.name, intent: leads.intent, source: leadSources.key,
        campaignCode: campaigns.code, owner: users.fullName, name: contacts.fullName, phone: contacts.primaryPhone, createdAt: leads.createdAt,
      })
      .from(leads)
      .innerJoin(contacts, eq(contacts.id, leads.contactId))
      .innerJoin(stages, eq(stages.id, leads.stageId))
      .innerJoin(leadSources, eq(leadSources.id, leads.sourceId))
      .leftJoin(campaigns, eq(campaigns.id, leads.campaignId))
      .leftJoin(users, eq(users.id, leads.ownerUserId))
      .where(and(eq(leads.code, code.toUpperCase()), isNull(leads.deletedAt)))
      .limit(1);
    return r;
  });
  if (!row) return apiError(404, 'not_found', 'No lead with this code', undefined, headers);

  await auditApi(principal, { action: 'view_sensitive', entityType: 'leads', entityId: row.id, summary: `API key ${principal.name} read lead ${row.code}`, req });
  return Response.json(
    {
      code: row.code,
      status: row.status,
      stage: row.stage,
      intent: row.intent,
      source: row.source,
      campaign_code: row.campaignCode,
      owner: row.owner,
      contact: { name: row.name, phone_masked: maskPhone(row.phone) },
      created_at: row.createdAt.toISOString(),
    },
    { headers },
  );
}
