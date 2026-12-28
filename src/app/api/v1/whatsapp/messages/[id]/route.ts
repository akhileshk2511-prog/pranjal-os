// GET /api/v1/whatsapp/messages/{id}: delivery status of one WhatsApp message.
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { messages } from '@/db/schema';
import { apiError, authenticateApi } from '@/modules/api-keys/auth';
import { toWhatsAppMessageView } from '../../../_lib/whatsapp-schemas';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const auth = await authenticateApi(req, 'whatsapp:read');
  if (!auth.ok) return auth.response;
  const { principal, headers } = auth;
  const { id } = await ctx.params;
  const [m] = z.uuid().safeParse(id).success
    ? await withOrg({ orgId: principal.orgId }, (tx) =>
        tx.select().from(messages).where(and(eq(messages.id, id), eq(messages.channel, 'whatsapp'), eq(messages.isInternalNote, false), isNull(messages.deletedAt))).limit(1),
      )
    : [];
  if (!m) return apiError(404, 'not_found', 'No such message', undefined, headers);
  return Response.json(toWhatsAppMessageView(m), { headers });
}
