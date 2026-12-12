'use server';
// Call review: run the transcript pipeline on demand, read the insight, and apply the requirement the client
// stated on the call to the lead (only when the agent accepts it).
import { after } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { aiOutputs, calls, leads } from '@/db/schema';
import { LlmError } from '@/integrations/llm';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { resolveLead } from '@/modules/leads/detail/access';
import { publishActivity } from '@/modules/timeline/write';
import { callAnalysisSchema, requirementPatch } from './logic';
import { callInsight, processCallTranscript, type CallInsight } from './service';

export async function fetchCallInsight(callId: string): Promise<CallInsight | null> {
  const session = await requireSession();
  if (!can(session, 'calls', 'view') || !/^[0-9a-f-]{36}$/i.test(callId)) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => callInsight(tx, callId));
}

export const transcribeCall = action(
  { module: 'calls', perm: 'view', input: z.object({ callId: z.string().uuid(), force: z.boolean().default(false) }) },
  async ({ tx, session, input }) => {
    const [c] = await tx.select({ id: calls.id, userId: calls.userId }).from(calls).where(eq(calls.id, input.callId)).limit(1);
    if (!c) throw new ActionError('Call not found');
    if (c.userId !== session.userId && !can(session, 'calls', 'approve')) throw new ActionError('Only the caller or a team lead can analyse this call');
    try {
      const r = await processCallTranscript(tx, { orgId: session.orgId, callId: c.id, userId: session.userId, force: input.force });
      if (!r) throw new ActionError('This call has no recording or talk time to analyse');
      if (r.activity) {
        const item = r.activity;
        after(() => publishActivity(session.orgId, item));
      }
      return r.insight;
    } catch (e) {
      if (e instanceof LlmError) throw new ActionError(e.message);
      throw e;
    }
  },
);

export const applyCallRequirement = action(
  { module: 'leads', perm: 'edit', input: z.object({ id: z.string().uuid(), apply: z.boolean() }), audit: { action: 'update', entityType: 'leads' } },
  async ({ tx, session, input, setAudit }) => {
    const [row] = await tx
      .select({ id: aiOutputs.id, leadId: aiOutputs.subjectId, output: aiOutputs.output, status: aiOutputs.status })
      .from(aiOutputs)
      .where(and(eq(aiOutputs.id, input.id), eq(aiOutputs.kind, 'requirement_extract')))
      .limit(1);
    if (!row?.leadId) throw new ActionError('That suggestion is gone');
    if (row.status !== 'draft') throw new ActionError('This suggestion was already reviewed');
    if (!input.apply) {
      await tx.update(aiOutputs).set({ status: 'rejected', updatedAt: new Date() }).where(eq(aiOutputs.id, row.id));
      return { applied: false, fields: [] as string[] };
    }
    const lead = await resolveLead(tx, session, row.leadId, 'edit');
    if (!lead) throw new ActionError('Lead not found or not yours to edit');
    const patch = requirementPatch(callAnalysisSchema.shape.extracted.parse(row.output));
    const fields = Object.keys(patch);
    if (fields.length) await tx.update(leads).set({ ...patch, updatedBy: session.userId, version: sql`${leads.version} + 1` }).where(eq(leads.id, lead.id));
    await tx.update(aiOutputs).set({ status: 'accepted', acceptedBy: session.userId, updatedAt: new Date() }).where(eq(aiOutputs.id, row.id));
    setAudit({ entityId: lead.id, summary: 'Requirement updated from call', meta: { aiOutputId: row.id, fields } });
    return { applied: true, fields };
  },
);
