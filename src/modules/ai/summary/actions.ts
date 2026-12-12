'use server';
// Lead summary and next best action, plus the shared accept/reject marks for any AI draft.
import { after } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { aiOutputs, leads, tasks } from '@/db/schema';
import { LlmError } from '@/integrations/llm';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { publish, topics } from '@/lib/realtime/server';
import { resolveLead } from '@/modules/leads/detail/access';
import { LEAD_UPDATED_EVENT } from '@/modules/timeline/types';
import { publishActivity, recordActivity } from '@/modules/timeline/write';
import { summarySchema, taskForAction, type LeadSummaryOutput } from './logic';
import { generateLeadSummary, latestLeadSummary, type AiDraftDTO } from './service';

/** Turns adapter errors into friendly action errors. */
export async function friendly<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof LlmError) throw new ActionError(e.message);
    throw e;
  }
}

export async function fetchLeadSummary(leadId: string): Promise<AiDraftDTO<LeadSummaryOutput> | null> {
  const session = await requireSession();
  if (!can(session, 'leads', 'view') || typeof leadId !== 'string' || leadId.length > 64) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const lead = await resolveLead(tx, session, leadId);
    return lead ? latestLeadSummary(tx, lead.id) : null;
  });
}

export const summariseLead = action(
  { module: 'leads', perm: 'view', input: z.object({ leadId: z.string().uuid() }) },
  async ({ tx, session, input }) => {
    const lead = await resolveLead(tx, session, input.leadId);
    if (!lead) throw new ActionError('Lead not found');
    return friendly(() => generateLeadSummary(tx, { orgId: session.orgId, userId: session.userId, leadId: lead.id }));
  },
);

export const acceptLeadSummary = action(
  {
    module: 'leads',
    perm: 'edit',
    input: z.object({ id: z.string().uuid(), summary: z.string().trim().min(10).max(700).optional(), createTask: z.boolean().default(true) }),
    audit: { action: 'update', entityType: 'leads' },
  },
  async ({ tx, session, input, setAudit }) => {
    const [row] = await tx
      .select({ id: aiOutputs.id, subjectId: aiOutputs.subjectId, output: aiOutputs.output, status: aiOutputs.status })
      .from(aiOutputs)
      .where(and(eq(aiOutputs.id, input.id), eq(aiOutputs.kind, 'lead_summary')))
      .limit(1);
    if (!row?.subjectId) throw new ActionError('That AI summary is gone');
    if (row.status !== 'draft') throw new ActionError('This summary was already reviewed');
    const lead = await resolveLead(tx, session, row.subjectId, 'edit');
    if (!lead) throw new ActionError('Lead not found or not yours to edit');
    const out = summarySchema.parse(row.output);
    const summary = input.summary ?? out.summary;
    const edited = summary !== out.summary;
    const [l] = await tx.select({ owner: leads.ownerUserId }).from(leads).where(eq(leads.id, lead.id));
    await tx.update(leads).set({ summary, nextBestAction: out.nextAction.title, updatedBy: session.userId, version: sql`${leads.version} + 1` }).where(eq(leads.id, lead.id));
    await tx.update(aiOutputs).set({ status: edited ? 'edited' : 'accepted', acceptedBy: session.userId, updatedAt: new Date() }).where(eq(aiOutputs.id, row.id));
    let taskId: string | null = null;
    if (input.createTask) {
      const t = taskForAction(out.nextAction.kind);
      const [task] = await tx
        .insert(tasks)
        .values({
          organisationId: session.orgId,
          createdBy: session.userId,
          type: t.type,
          priority: t.priority,
          title: out.nextAction.title,
          description: out.nextAction.why,
          assigneeId: l?.owner ?? session.userId,
          leadId: lead.id,
          contactId: lead.contactId,
          dueAt: new Date(Date.now() + out.nextAction.dueInHours * 3_600_000),
          source: 'ai',
        })
        .returning({ id: tasks.id });
      taskId = task!.id;
    }
    const item = await recordActivity(tx, {
      orgId: session.orgId,
      type: 'ai',
      subjectType: 'lead',
      subjectId: lead.id,
      leadId: lead.id,
      contactId: lead.contactId,
      actorUserId: session.userId,
      title: `AI summary ${edited ? 'edited and saved' : 'accepted'}${taskId ? `, task: ${out.nextAction.title}` : ''}`,
      body: summary,
      refTable: 'ai_outputs',
      refId: row.id,
      touchLead: false,
    });
    setAudit({ entityId: lead.id, summary: 'AI summary accepted', meta: { aiOutputId: row.id, taskId } });
    after(async () => {
      await publishActivity(session.orgId, item);
      await publish(topics.lead(lead.id), LEAD_UPDATED_EVENT, { id: lead.id, summary, nextBestAction: out.nextAction.title });
    });
    return { id: row.id, taskId, summary };
  },
);

/** Marks any AI draft as rejected (thumbs down) or as used. RLS keeps it to the user's organisation. */
export const markAiOutput = action(
  { module: 'ai', perm: 'view', input: z.object({ id: z.string().uuid(), status: z.enum(['accepted', 'edited', 'rejected']) }) },
  async ({ tx, session, input }) => {
    const [r] = await tx
      .update(aiOutputs)
      .set({ status: input.status, acceptedBy: input.status === 'rejected' ? null : session.userId, updatedAt: new Date() })
      .where(and(eq(aiOutputs.id, input.id), eq(aiOutputs.status, 'draft')))
      .returning({ id: aiOutputs.id });
    return { id: r?.id ?? input.id, changed: !!r };
  },
);
