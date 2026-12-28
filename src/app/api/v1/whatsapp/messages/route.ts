// POST /api/v1/whatsapp/messages: send a WhatsApp message to a contact from another tool. It lands in the shared
// inbox like any other reply, and follows the same rules: 24 hour window, approved templates, opt-outs.
import { and, desc, eq, isNull } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { contacts, messages, messageTemplates } from '@/db/schema';
import { apiError, auditApi, authenticateApi, type ApiPrincipal } from '@/modules/api-keys/auth';
import { phoneKey } from '@/modules/leads/capture-schema';
import { interactiveContent } from '@/modules/messaging/interactive';
import { placeholders } from '@/modules/messaging/render';
import { MessagingError, publishOutbound, sendOutbound, upsertConversation, type OutboundInput, type OutboundResult } from '@/modules/messaging/service';
import { SKIP_LABEL } from '@/modules/outbound/eligibility';
import { eligibilityOf, loadFacts } from '@/modules/outbound/facts';
import { fieldErrors } from '../../_lib/schemas';
import { sendWhatsAppBody, toWhatsAppMessageView } from '../../_lib/whatsapp-schemas';
import type { z } from 'zod';

class Invalid extends Error {
  constructor(readonly field: string, message: string) {
    super(message);
  }
}

async function send(tx: Tx, p: ApiPrincipal, b: z.infer<typeof sendWhatsAppBody>): Promise<OutboundResult> {
  const [contact] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(isNull(contacts.deletedAt), eq(contacts.phoneNormalized, phoneKey(b.to)!)))
    .orderBy(desc(contacts.updatedAt))
    .limit(1);
  if (!contact) throw new Invalid('to', 'No contact has this number. Create a lead first with POST /leads.');

  let payload: OutboundInput;
  let marketing = false;
  if (b.type === 'template') {
    const [t] = await tx
      .select()
      .from(messageTemplates)
      .where(and(eq(messageTemplates.channel, 'whatsapp'), eq(messageTemplates.name, b.template.name), eq(messageTemplates.language, b.template.language), eq(messageTemplates.approval, 'approved'), isNull(messageTemplates.deletedAt)))
      .limit(1);
    if (!t) throw new Invalid('template.name', 'No approved template with this name and language');
    marketing = t.category === 'marketing';
    const values = new Map(
      placeholders(t.body).map((k) => {
        const v = b.template.variables[k]?.trim() || t.variables.find((x) => x.key === k)?.fallback;
        if (!v) throw new Invalid(`template.variables.${k}`, 'This template needs a value here');
        return [k, v];
      }),
    );
    payload = {
      kind: 'template', templateId: t.id, templateName: t.name, language: t.language, variables: [...values.values()],
      renderedBody: t.body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, k: string) => values.get(k)!),
    };
  } else if (b.type === 'interactive') payload = { kind: 'interactive', body: b.body, ...interactiveContent(b) };
  else payload = { kind: 'text', body: b.text };

  const facts = (await loadFacts(tx, 'whatsapp', [contact.id])).get(contact.id);
  const may = eligibilityOf('whatsapp', marketing ? 'marketing' : 'service', facts);
  if (!may.ok) throw new MessagingError(SKIP_LABEL[may.reason]);
  const conv = await upsertConversation(tx, { orgId: p.orgId, channel: 'whatsapp', address: facts!.address!, contactId: contact.id });
  return sendOutbound(tx, { orgId: p.orgId, userId: null, fullName: null }, conv.id, { ...payload, replyToId: b.reply_to });
}

export async function POST(req: Request): Promise<Response> {
  const auth = await authenticateApi(req, 'whatsapp:send');
  if (!auth.ok) return auth.response;
  const { principal, headers } = auth;
  const parsed = sendWhatsAppBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(422, 'invalid_body', 'Check the highlighted fields', { fields: fieldErrors(parsed.error) }, headers);
  try {
    const { r, row } = await withOrg({ orgId: principal.orgId }, async (tx) => {
      const r = await send(tx, principal, parsed.data);
      const [row] = await tx.select().from(messages).where(eq(messages.id, r.message.id)).limit(1);
      return { r, row: row! };
    });
    await publishOutbound(principal.orgId, r);
    await auditApi(principal, { action: 'create', entityType: 'messages', entityId: row.id, summary: `API key ${principal.name} sent a WhatsApp message`, req });
    return Response.json(toWhatsAppMessageView(row), { status: 201, headers });
  } catch (e) {
    if (e instanceof Invalid) return apiError(422, 'invalid_body', e.message, { fields: { [e.field]: e.message } }, headers);
    if (e instanceof MessagingError) return apiError(409, 'not_sent', e.message, undefined, headers);
    throw e;
  }
}
