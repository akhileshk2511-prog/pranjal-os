'use server';
// Workflow actions: create, save the canvas, switch on/pause, start for a lead or a segment, cancel a run.
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { leads, segments, workflowRuns, workflows } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { segmentMemberLeads } from '@/modules/segments/service';
import { newGraph, validateGraph } from './graph';
import { listRuns } from './queries';
import { cancelRuns, enrollLeads } from './runner';
import { createWorkflowInput, enrollInput, saveWorkflowInput, statusInput } from './schema';

export const createWorkflow = action(
  { module: 'automation', perm: 'create', input: createWorkflowInput, audit: { action: 'create', entityType: 'workflows' }, tags: ['workflows'] },
  async ({ tx, session, input }) => {
    const [w] = await tx
      .insert(workflows)
      .values({ organisationId: session.orgId, createdBy: session.userId, name: input.name, trigger: input.trigger, graph: newGraph(input.trigger), status: 'draft' })
      .returning({ id: workflows.id });
    return { id: w!.id };
  },
);

export const saveWorkflow = action(
  { module: 'automation', perm: 'edit', input: saveWorkflowInput, audit: { action: 'update', entityType: 'workflows' }, tags: ['workflows'] },
  async ({ tx, session, input, setAudit }) => {
    const [cur] = await tx.select().from(workflows).where(and(eq(workflows.id, input.id), isNull(workflows.deletedAt))).limit(1);
    if (!cur) throw new ActionError('Automation not found');
    const trig = input.graph.nodes.find((n) => n.kind === 'trigger');
    if (trig) trig.config = { ...trig.config, event: cur.trigger };
    const issues = validateGraph(input.graph);
    // Drafts may be half built; a live workflow must stay valid.
    if (cur.status === 'active' && issues.length) throw new ActionError(`Fix this before saving a live automation: ${issues[0]!.message}`);
    await tx
      .update(workflows)
      .set({
        name: input.name,
        description: input.description ?? null,
        graph: input.graph,
        triggerConfig: input.triggerConfig,
        allowAutoSend: input.allowAutoSend,
        rateLimit: { ...cur.rateLimit, perContactPerDay: input.perContactPerDay },
        version: cur.version + 1,
        updatedBy: session.userId,
        updatedAt: new Date(),
      })
      .where(eq(workflows.id, input.id));
    setAudit({ entityId: input.id, summary: `Saved automation ${input.name} (version ${cur.version + 1})` });
    return { id: input.id, version: cur.version + 1, issues };
  },
);

export const setWorkflowStatus = action(
  { module: 'automation', perm: 'edit', input: statusInput, audit: { action: 'update', entityType: 'workflows' }, tags: ['workflows'] },
  async ({ tx, input, setAudit }) => {
    const [w] = await tx.select().from(workflows).where(and(eq(workflows.id, input.id), isNull(workflows.deletedAt))).limit(1);
    if (!w) throw new ActionError('Automation not found');
    if (input.status === 'active') {
      const issues = validateGraph(w.graph);
      if (issues.length) throw new ActionError(issues[0]!.message);
    }
    let cancelled = 0;
    if (input.status === 'archived') {
      const live = await tx.select({ id: workflowRuns.id }).from(workflowRuns).where(and(eq(workflowRuns.workflowId, w.id)));
      cancelled = await cancelRuns(tx, live.map((r) => r.id));
    }
    await tx.update(workflows).set({ status: input.status, updatedAt: new Date() }).where(eq(workflows.id, w.id));
    setAudit({ entityId: w.id, summary: `Automation ${w.name} is now ${input.status}${cancelled ? `, ${cancelled} runs stopped` : ''}` });
    return { id: w.id, status: input.status, cancelled };
  },
);

export const startWorkflow = action(
  { module: 'automation', perm: 'edit', input: enrollInput, audit: { action: 'update', entityType: 'workflows' }, tags: ['workflows'] },
  async ({ tx, session, input, setAudit }) => {
    const [w] = await tx.select().from(workflows).where(and(eq(workflows.id, input.workflowId), isNull(workflows.deletedAt))).limit(1);
    if (!w) throw new ActionError('Automation not found');
    const issues = validateGraph(w.graph);
    if (issues.length) throw new ActionError(`Fix this first: ${issues[0]!.message}`);
    if (w.status === 'archived') throw new ActionError('This automation is archived');
    let members: { leadId: string | null; contactId: string }[];
    let label: string;
    if ('leadCode' in input) {
      const [l] = await tx.select({ id: leads.id, contactId: leads.contactId, code: leads.code }).from(leads).where(and(eq(leads.code, input.leadCode.toUpperCase()), isNull(leads.deletedAt))).limit(1);
      if (!l) throw new ActionError('No lead with that code', { leadCode: ['No lead with that code'] });
      members = [{ leadId: l.id, contactId: l.contactId }];
      label = l.code;
    } else {
      const [s] = await tx.select({ name: segments.name }).from(segments).where(and(eq(segments.id, input.segmentId), isNull(segments.deletedAt))).limit(1);
      if (!s) throw new ActionError('Segment not found');
      members = await segmentMemberLeads(tx, input.segmentId);
      label = `segment ${s.name}`;
    }
    const res = await enrollLeads(tx, session.orgId, w.id, members, session.userId);
    setAudit({ entityId: w.id, summary: `Started ${w.name} for ${label}: ${res.started.length} started, ${res.skipped} already in it` });
    return { started: res.started.length, skipped: res.skipped, runIds: res.started };
  },
);

export const cancelRun = action(
  { module: 'automation', perm: 'edit', input: z.object({ id: z.uuid() }), audit: { action: 'update', entityType: 'workflow_runs' }, tags: ['workflows'] },
  async ({ tx, input }) => {
    const n = await cancelRuns(tx, [input.id]);
    if (!n) throw new ActionError('This run has already ended');
    return { id: input.id };
  },
);

/** Fresh run history for the editor's side panel and the history page (polled while runs are live). */
export const fetchRuns = action(
  { module: 'automation', perm: 'view', input: z.object({ workflowId: z.uuid().optional(), q: z.string().max(60).optional(), status: z.enum(['running', 'waiting', 'completed', 'failed', 'cancelled']).optional() }) },
  async ({ tx, input }) => listRuns(tx, { ...input, limit: 50 }),
);
