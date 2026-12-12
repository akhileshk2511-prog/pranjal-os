// Workflow reads: list with run counts, the editor payload, run history with steps.
import 'server-only';
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { contacts, leads, messageTemplates, pipelines, stages, users, workflowRuns, workflowRunSteps, workflows } from '@/db/schema';
import { segmentPicker } from '@/modules/segments/queries';
import { describeNode, type WorkflowGraph, type WorkflowTrigger } from './graph';

export interface WorkflowRow {
  id: string;
  name: string;
  description: string | null;
  status: 'draft' | 'active' | 'paused' | 'archived';
  trigger: WorkflowTrigger;
  steps: number;
  live: number;
  completed7d: number;
  updatedAt: string;
}

export async function listWorkflows(tx: Tx, opts: { archived?: boolean } = {}): Promise<WorkflowRow[]> {
  const rows = await tx
    .select({
      id: workflows.id, name: workflows.name, description: workflows.description, status: workflows.status, trigger: workflows.trigger, graph: workflows.graph, updatedAt: workflows.updatedAt,
      live: sql<number>`(select count(*)::int from workflow_runs r where r.workflow_id = ${workflows.id} and r.status in ('running', 'waiting'))`,
      completed7d: sql<number>`(select count(*)::int from workflow_runs r where r.workflow_id = ${workflows.id} and r.status = 'completed' and r.finished_at > now() - interval '7 days')`,
    })
    .from(workflows)
    .where(and(isNull(workflows.deletedAt), opts.archived ? eq(workflows.status, 'archived') : sql`${workflows.status} <> 'archived'`))
    .orderBy(sql`case ${workflows.status} when 'active' then 0 when 'paused' then 1 else 2 end`, desc(workflows.updatedAt))
    .limit(200);
  return rows.map(({ graph, ...r }) => ({ ...r, steps: Math.max(0, graph.nodes.length - 1), updatedAt: r.updatedAt.toISOString() }));
}

export interface WorkflowDetail {
  id: string;
  name: string;
  description: string | null;
  status: WorkflowRow['status'];
  trigger: WorkflowTrigger;
  triggerConfig: { stageId?: string; segmentId?: string };
  graph: WorkflowGraph;
  allowAutoSend: boolean;
  perContactPerDay: number;
  version: number;
  updatedAt: string;
}

export async function getWorkflow(tx: Tx, id: string): Promise<WorkflowDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [w] = await tx.select().from(workflows).where(and(eq(workflows.id, id), isNull(workflows.deletedAt))).limit(1);
  if (!w) return null;
  return {
    id: w.id, name: w.name, description: w.description, status: w.status, trigger: w.trigger, triggerConfig: w.triggerConfig as WorkflowDetail['triggerConfig'],
    graph: w.graph, allowAutoSend: w.allowAutoSend, perContactPerDay: w.rateLimit.perContactPerDay ?? 1, version: w.version, updatedAt: w.updatedAt.toISOString(),
  };
}

export interface EditorOptions {
  templates: { id: string; name: string; channel: 'whatsapp' | 'sms' | 'email'; category: string }[];
  users: { id: string; name: string }[];
  stages: { id: string; name: string }[];
  segments: { id: string; name: string; count: number }[];
}

export async function editorOptions(tx: Tx): Promise<EditorOptions> {
  const [tpl, us, st, seg] = await Promise.all([
    tx
      .select({ id: messageTemplates.id, name: messageTemplates.name, channel: messageTemplates.channel, category: messageTemplates.category })
      .from(messageTemplates)
      .where(and(isNull(messageTemplates.deletedAt), eq(messageTemplates.approval, 'approved'), sql`${messageTemplates.channel} in ('whatsapp', 'sms', 'email')`))
      .orderBy(asc(messageTemplates.channel), asc(messageTemplates.name)),
    tx.select({ id: users.id, name: users.fullName }).from(users).where(and(isNull(users.deletedAt), eq(users.isActive, true))).orderBy(asc(users.fullName)),
    tx
      .select({ id: stages.id, name: sql<string>`${pipelines.name} || ': ' || ${stages.name}` })
      .from(stages)
      .innerJoin(pipelines, eq(pipelines.id, stages.pipelineId))
      .where(and(isNull(stages.deletedAt), isNull(pipelines.deletedAt)))
      .orderBy(asc(pipelines.name), asc(stages.position)),
    segmentPicker(tx),
  ]);
  return { templates: tpl as EditorOptions['templates'], users: us, stages: st, segments: seg };
}

export interface RunRow {
  id: string;
  workflowId: string;
  workflowName: string;
  status: 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled';
  contactName: string | null;
  leadCode: string | null;
  currentNodeId: string | null;
  nextWakeAt: string | null;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  steps: { nodeId: string; label: string; status: string; output: Record<string, unknown> | null; error: string | null; at: string }[];
}

export async function listRuns(tx: Tx, f: { workflowId?: string; q?: string; status?: RunRow['status']; limit?: number } = {}): Promise<RunRow[]> {
  const conds: SQL[] = [isNull(workflowRuns.deletedAt)];
  if (f.workflowId) conds.push(eq(workflowRuns.workflowId, f.workflowId));
  if (f.status) conds.push(eq(workflowRuns.status, f.status));
  const q = f.q?.trim().slice(0, 60).replace(/[%_]/g, '');
  if (q) conds.push(sql`(${contacts.fullName} ilike ${`%${q}%`} or ${leads.code} ilike ${`%${q}%`})`);
  const rows = await tx
    .select({
      id: workflowRuns.id, workflowId: workflowRuns.workflowId, workflowName: workflows.name, status: workflowRuns.status, contactName: contacts.fullName, leadCode: leads.code,
      currentNodeId: workflowRuns.currentNodeId, nextWakeAt: workflowRuns.nextWakeAt, startedAt: workflowRuns.startedAt, finishedAt: workflowRuns.finishedAt, error: workflowRuns.error,
    })
    .from(workflowRuns)
    .innerJoin(workflows, eq(workflows.id, workflowRuns.workflowId))
    .leftJoin(leads, and(eq(workflowRuns.subjectType, 'lead'), eq(leads.id, workflowRuns.subjectId)))
    .leftJoin(contacts, eq(contacts.id, sql`(${workflowRuns.context}->>'contactId')::uuid`))
    .where(and(...conds))
    .orderBy(desc(workflowRuns.startedAt))
    .limit(f.limit ?? 100);
  const ids = rows.map((r) => r.id);
  const steps = ids.length
    ? await tx
        .select({ runId: workflowRunSteps.runId, nodeId: workflowRunSteps.nodeId, status: workflowRunSteps.status, output: workflowRunSteps.output, error: workflowRunSteps.error, at: workflowRunSteps.startedAt })
        .from(workflowRunSteps)
        .where(inArray(workflowRunSteps.runId, ids))
        .orderBy(asc(workflowRunSteps.startedAt), asc(workflowRunSteps.id))
    : [];
  const wfIds = [...new Set(rows.map((r) => r.workflowId))];
  const graphs = new Map(
    (wfIds.length ? await tx.select({ id: workflows.id, graph: workflows.graph }).from(workflows).where(inArray(workflows.id, wfIds)) : []).map((w) => [w.id, w.graph]),
  );
  const labelOf = (wfId: string, nodeId: string) => {
    const n = graphs.get(wfId)?.nodes.find((x) => x.id === nodeId);
    return n ? describeNode(n) : 'Removed step';
  };
  return rows.map((r) => ({
    ...r,
    nextWakeAt: r.nextWakeAt?.toISOString() ?? null,
    startedAt: r.startedAt.toISOString(),
    finishedAt: r.finishedAt?.toISOString() ?? null,
    steps: steps.filter((s) => s.runId === r.id).map((s) => ({ nodeId: s.nodeId, label: labelOf(r.workflowId, s.nodeId), status: s.status, output: s.output ?? null, error: s.error, at: s.at.toISOString() })),
  }));
}
