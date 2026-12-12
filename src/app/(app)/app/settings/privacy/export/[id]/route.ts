// GET: the data principal's export for an access or export request, as a JSON download. Audited.
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { dpdpRequests } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { writeAudit } from '@/lib/audit';
import { can } from '@/lib/rbac';
import { buildExport } from '@/modules/privacy/service';

export async function GET(_req: Request, ctx: RouteContext<'/app/settings/privacy/export/[id]'>): Promise<Response> {
  const session = await getSession();
  if (!session) return new Response('Sign in first', { status: 401 });
  if (!can(session, 'contacts', 'export')) return new Response('Not allowed', { status: 403 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const out = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [r] = await tx.select().from(dpdpRequests).where(and(eq(dpdpRequests.id, id), isNull(dpdpRequests.deletedAt))).limit(1);
    if (!r || !r.contactId || (r.kind !== 'export' && r.kind !== 'access')) return null;
    const data = await buildExport(tx, r.contactId);
    await writeAudit(tx, { orgId: session.orgId, actorId: session.userId, actorType: 'user', action: 'export', entityType: 'dpdp_requests', entityId: r.id, summary: 'Downloaded a data principal export' });
    if (r.status === 'open') await tx.update(dpdpRequests).set({ status: 'in_progress', updatedBy: session.userId, updatedAt: new Date() }).where(eq(dpdpRequests.id, r.id));
    return { data, code: r.id.slice(-6) };
  });
  if (!out) return new Response('Not found', { status: 404 });
  return new Response(JSON.stringify(out.data, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="personal-data-${out.code}.json"`,
      'cache-control': 'no-store',
    },
  });
}
