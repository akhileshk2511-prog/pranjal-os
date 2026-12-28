// GET /api/v1/whatsapp/templates: approved templates and the values each one needs.
import { withOrg } from '@/db/client';
import { authenticateApi } from '@/modules/api-keys/auth';
import { placeholders } from '@/modules/messaging/render';
import { listTemplates } from '@/modules/templates/queries';

export async function GET(req: Request): Promise<Response> {
  const auth = await authenticateApi(req, 'whatsapp:read');
  if (!auth.ok) return auth.response;
  const rows = await withOrg({ orgId: auth.principal.orgId }, (tx) => listTemplates(tx, { channel: 'whatsapp', approvedOnly: true }));
  return Response.json(
    { items: rows.map((t) => ({ name: t.name, language: t.language, category: t.category, body: t.body, variables: placeholders(t.body) })) },
    { headers: auth.headers },
  );
}
