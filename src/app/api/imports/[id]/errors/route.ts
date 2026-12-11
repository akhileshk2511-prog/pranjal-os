// GET /api/imports/<id>/errors: downloads the row errors of an import as CSV.
import type { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { withOrg } from '@/db/client';
import { imports } from '@/db/schema';
import { errorsToCsv } from '@/modules/imports/parse';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return new Response('Please sign in again', { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const row = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [r] = await tx
      .select({ errorRows: imports.errorRows })
      .from(imports)
      .where(and(eq(imports.id, id), eq(imports.organisationId, session.orgId)))
      .limit(1);
    return r;
  });
  if (!row) return new Response('Not found', { status: 404 });
  const csv = errorsToCsv(row.errorRows ?? []);
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="import-errors-${id.slice(0, 8)}.csv"`,
      'cache-control': 'private, no-store',
    },
  });
}
