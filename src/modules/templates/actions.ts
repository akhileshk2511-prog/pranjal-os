'use server';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { messageTemplates } from '@/db/schema';
import { explainMetaError } from '@/integrations/meta/graph';
import { action, ActionError } from '@/lib/action';
import { waConnection } from '@/modules/whatsapp/connection';
import { submitToMeta, syncFromMeta } from './meta-sync';
import { lintTemplate } from './validate';
import { idInput, saveTemplateInput } from './schema';
import { toDto, type TemplateDto } from './queries';

const TAG = 'templates';

export const saveTemplate = action(
  { module: 'templates', perm: 'edit', input: saveTemplateInput, audit: { action: 'update', entityType: 'message_templates' }, tags: [TAG] },
  async ({ tx, session, input, setAudit }): Promise<TemplateDto> => {
    const lint = lintTemplate({ ...input, variables: input.variables });
    if (lint.errors.length) throw new ActionError(lint.errors[0]!, { body: lint.errors });
    const [clash] = await tx
      .select({ id: messageTemplates.id })
      .from(messageTemplates)
      .where(
        and(
          eq(messageTemplates.channel, input.channel),
          eq(messageTemplates.name, input.name),
          eq(messageTemplates.language, input.language),
          isNull(messageTemplates.deletedAt),
          input.id ? ne(messageTemplates.id, input.id) : undefined,
        ),
      )
      .limit(1);
    if (clash) throw new ActionError('A template with this name already exists', { name: ['Pick a different name'] });
    const values = {
      channel: input.channel,
      name: input.name,
      category: input.category,
      language: input.language,
      subject: input.channel === 'email' ? (input.subject ?? null) : null,
      body: input.body,
      html: null,
      footer: input.footer || null,
      variables: input.variables,
      buttons: input.buttons,
      dltTemplateId: input.channel === 'sms' ? input.dltTemplateId || null : null,
      senderId: input.channel === 'sms' ? input.senderId || null : null,
      updatedBy: session.userId,
    };
    if (input.id) {
      // Any edit to an approved WhatsApp or SMS template sends it back for approval.
      const [cur] = await tx.select().from(messageTemplates).where(eq(messageTemplates.id, input.id)).limit(1);
      if (!cur) throw new ActionError('Template not found');
      const changed =
        cur.body !== input.body || cur.subject !== values.subject || cur.footer !== values.footer || cur.name !== input.name || cur.language !== input.language || cur.category !== input.category ||
        cur.buttons.map((b) => `${b.kind}:${b.label}:${b.value ?? ''}`).join() !== input.buttons.map((b) => `${b.kind}:${b.label}:${b.value ?? ''}`).join();
      const approval = input.channel === 'email' ? 'approved' : changed ? 'draft' : cur.approval;
      const [row] = await tx.update(messageTemplates).set({ ...values, approval }).where(eq(messageTemplates.id, input.id)).returning();
      setAudit({ summary: `Edited template ${input.name}` });
      return toDto(row!);
    }
    const [row] = await tx
      .insert(messageTemplates)
      .values({ ...values, organisationId: session.orgId, createdBy: session.userId, approval: input.channel === 'email' ? 'approved' : 'draft' })
      .returning();
    setAudit({ summary: `Created template ${input.name}` });
    return toDto(row!);
  },
);

/**
 * Submit for approval. WhatsApp goes to Meta, SMS to the DLT operator portal. In development (no LIVE_MODE)
 * the mock approves immediately so flows can be tested end to end.
 */
export const submitTemplate = action(
  { module: 'templates', perm: 'edit', input: idInput, audit: { action: 'approve', entityType: 'message_templates' }, tags: [TAG] },
  async ({ tx, input, setAudit }): Promise<TemplateDto> => {
    const [cur] = await tx.select().from(messageTemplates).where(eq(messageTemplates.id, input.id)).limit(1);
    if (!cur) throw new ActionError('Template not found');
    const lint = lintTemplate({ ...cur, channel: cur.channel as 'whatsapp' | 'sms' | 'email' });
    if (lint.errors.length) throw new ActionError(lint.errors[0]!);
    if (cur.channel === 'sms' && (!cur.dltTemplateId || !cur.senderId)) throw new ActionError('Add the DLT template id and header before submitting');
    const live = process.env.LIVE_MODE === 'true';
    let approval: 'pending' | 'approved' | 'rejected' | 'paused' = live ? 'pending' : 'approved';
    let providerTemplateId = cur.providerTemplateId ?? (live ? null : `mock-${cur.name}`);
    if (live && cur.channel === 'whatsapp') {
      const conn = await waConnection(tx);
      if (!conn) throw new ActionError('Connect your number in Settings, WhatsApp first');
      try {
        ({ id: providerTemplateId, approval } = await submitToMeta(conn, cur));
      } catch (e) {
        throw new ActionError(explainMetaError(e));
      }
    }
    const [row] = await tx
      .update(messageTemplates)
      .set({ approval, rejectionReason: null, providerTemplateId })
      .where(eq(messageTemplates.id, input.id))
      .returning();
    setAudit({ summary: `${live ? 'Submitted' : 'Approved (mock)'} template ${cur.name}` });
    return toDto(row!);
  },
);

/** Ask Meta for the current state of every WhatsApp template. */
export const checkTemplateApprovals = action(
  { module: 'templates', perm: 'edit', input: z.object({}), tags: [TAG] },
  async ({ tx }): Promise<{ changed: number; onlyAtMeta: string[] }> => {
    const conn = await waConnection(tx);
    if (!conn) throw new ActionError('Connect your number in Settings, WhatsApp first');
    try {
      return await syncFromMeta(tx, conn);
    } catch (e) {
      throw new ActionError(explainMetaError(e));
    }
  },
);

export const deleteTemplate = action(
  { module: 'templates', perm: 'delete', input: idInput, audit: { action: 'delete', entityType: 'message_templates' }, tags: [TAG] },
  async ({ tx, session, input }) => {
    const [row] = await tx
      .update(messageTemplates)
      .set({ deletedAt: new Date(), updatedBy: session.userId })
      .where(eq(messageTemplates.id, input.id))
      .returning({ id: messageTemplates.id });
    if (!row) throw new ActionError('Template not found');
    return row;
  },
);
