// Workflow runner. The database is the source of truth: a run row holds the current step and when to wake up,
// pg-boss jobs ('workflow.run') are only wake-up calls, and reminder.tick sweeps anything a lost job left behind.
//   emitEvent(tx, orgId, event)  -> starts runs for active workflows whose trigger matches (call it inside your tx)
//   enrollLeads(tx, ...)         -> starts runs by hand or for every member of a segment
//   advanceRun(orgId, runId)     -> executes steps until the run waits, finishes or fails
import 'server-only';
import { after } from 'next/server';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { contacts, leads, messageTemplates, tasks, workflowRuns, workflowRunSteps, workflows } from '@/db/schema';
import { inPromotionalWindow, validateSmsSend } from '@/integrations/sms';
import { enqueue } from '@/lib/jobs';
import { purposeOf, senderContext } from '@/modules/broadcasts/service';
import { eligibilityOf, loadFacts } from '@/modules/outbound/facts';
import { sendOutbound } from '@/modules/outbound/send';
import { unsubscribeToken } from '@/modules/outbound/signing';
import { leadInSegment } from '@/modules/segments/service';
import { siteUrl } from '@/modules/site/urls';
import { firstNameOf, renderTemplate, templateParams, textToHtml, type MergeContext } from '@/modules/templates/render';
import { recordActivity } from '@/modules/timeline/write';
import {
  branchSide, describeNode, evaluateCondition, nextNodeId, triggerMatches, triggerNode, waitSeconds,
  type ActionConfig, type BranchConfig, type ConditionConfig, type Facts, type TriggerConfig, type WaitConfig, type WorkflowGraph, type WorkflowTrigger,
} from './graph';

export interface WorkflowEvent {
  type: WorkflowTrigger;
  leadId?: string | null;
  contactId?: string | null;
  /** Matched against the trigger config, e.g. { stageId } for stage_changed. Stored on the run as context. */
  data?: Record<string, unknown>;
}

const MAX_STEPS_PER_ADVANCE = 40;

/** Runs fn after the current transaction commits: next/server after() in a request, a short timer elsewhere. */
function afterCommit(fn: () => Promise<unknown>): void {
  const run = () => void fn().catch((e: unknown) => console.warn('[workflows] wake failed', e));
  try {
    after(run);
  } catch {
    setTimeout(run, 1500);
  }
}

export async function scheduleWake(orgId: string, runId: string, at?: Date): Promise<void> {
  await enqueue('workflow.run', { orgId, workflowRunId: runId }, { startAfter: at, singletonKey: `wf:${runId}:${at ? at.getTime() : 'now'}`, singletonSeconds: 60 });
}

async function contactOf(tx: Tx, leadId: string): Promise<string | null> {
  const [l] = await tx.select({ contactId: leads.contactId }).from(leads).where(eq(leads.id, leadId)).limit(1);
  return l?.contactId ?? null;
}

async function startRun(
  tx: Tx,
  wf: { id: string; organisationId: string; version: number; graph: WorkflowGraph; rateLimit: { perContactPerDay?: number } },
  subject: { leadId: string | null; contactId: string },
  context: Record<string, unknown>,
  actorUserId: string | null,
): Promise<string | null> {
  const t = triggerNode(wf.graph);
  if (!t) return null;
  const subjectType = subject.leadId ? 'lead' : 'contact';
  const subjectId = subject.leadId ?? subject.contactId;
  // One live run per workflow and subject, and at most N starts a day.
  const [busy] = await tx.execute<{ live: number; today: number }>(sql`
    select count(*) filter (where status in ('running', 'waiting'))::int as live,
           count(*) filter (where started_at > now() - interval '1 day')::int as today
    from workflow_runs where workflow_id = ${wf.id} and subject_id = ${subjectId}`);
  if ((busy?.live ?? 0) > 0) return null;
  const perDay = wf.rateLimit.perContactPerDay ?? 1;
  if ((busy?.today ?? 0) >= perDay) return null;
  const [run] = await tx
    .insert(workflowRuns)
    .values({
      organisationId: wf.organisationId,
      createdBy: actorUserId,
      workflowId: wf.id,
      workflowVersion: wf.version,
      subjectType,
      subjectId,
      status: 'running',
      currentNodeId: t.id,
      context: { ...context, contactId: subject.contactId, leadId: subject.leadId },
      nextWakeAt: new Date(),
    })
    .returning({ id: workflowRuns.id });
  return run!.id;
}

/** Starts runs for every active workflow listening to this event. Safe inside any org-scoped transaction. */
export async function emitEvent(tx: Tx, orgId: string, event: WorkflowEvent): Promise<string[]> {
  const active = await tx
    .select({ id: workflows.id, organisationId: workflows.organisationId, version: workflows.version, graph: workflows.graph, triggerConfig: workflows.triggerConfig, rateLimit: workflows.rateLimit })
    .from(workflows)
    .where(and(eq(workflows.organisationId, orgId), eq(workflows.status, 'active'), eq(workflows.trigger, event.type), isNull(workflows.deletedAt)));
  if (!active.length) return [];
  const leadId = event.leadId ?? null;
  const contactId = event.contactId ?? (leadId ? await contactOf(tx, leadId) : null);
  if (!contactId) return [];
  const ids: string[] = [];
  for (const wf of active) {
    const cfg = wf.triggerConfig as TriggerConfig;
    if (!triggerMatches(cfg, event.data)) continue;
    if (cfg.segmentId && (!leadId || !(await leadInSegment(tx, String(cfg.segmentId), leadId)))) continue;
    const id = await startRun(tx, wf, { leadId, contactId }, { event: event.type, ...(event.data ?? {}) }, null);
    if (id) ids.push(id);
  }
  if (ids.length) afterCommit(() => Promise.all(ids.map((id) => scheduleWake(orgId, id))));
  return ids;
}

/** Starts the workflow for these people now (manual trigger, a segment, or a test run). Returns started and skipped. */
export async function enrollLeads(
  tx: Tx,
  orgId: string,
  workflowId: string,
  members: { leadId: string | null; contactId: string }[],
  actorUserId: string | null,
  opts: { wake?: boolean } = {},
): Promise<{ started: string[]; skipped: number }> {
  const [wf] = await tx
    .select({ id: workflows.id, organisationId: workflows.organisationId, version: workflows.version, graph: workflows.graph, rateLimit: workflows.rateLimit })
    .from(workflows)
    .where(and(eq(workflows.id, workflowId), isNull(workflows.deletedAt)))
    .limit(1);
  if (!wf) return { started: [], skipped: members.length };
  const started: string[] = [];
  for (const m of members) {
    // Manual starts ignore the daily cap but still never double up on a live run.
    const id = await startRun(tx, { ...wf, rateLimit: { perContactPerDay: 1000 } }, m, { event: 'manual' }, actorUserId);
    if (id) started.push(id);
  }
  if (started.length && opts.wake !== false) afterCommit(() => Promise.all(started.map((id) => scheduleWake(orgId, id))));
  return { started, skipped: members.length - started.length };
}

type RunRow = typeof workflowRuns.$inferSelect;
type WorkflowRow = typeof workflows.$inferSelect;

async function loadFactsFor(tx: Tx, run: RunRow): Promise<Facts> {
  const leadId = run.subjectType === 'lead' ? run.subjectId : null;
  if (!leadId) {
    const cid = String(run.context.contactId ?? run.subjectId);
    const [c] = await tx.select({ email: contacts.primaryEmail, wa: sql<string | null>`coalesce(${contacts.whatsappPhone}, ${contacts.primaryPhone})` }).from(contacts).where(eq(contacts.id, cid)).limit(1);
    return { 'contact.hasEmail': !!c?.email, 'contact.hasWhatsapp': !!c?.wa };
  }
  const [r] = await tx.execute<{ status: string; temperature: string; intent: string; score: number; is_nri: boolean; visits_count: number; days: number; has_owner: boolean; has_email: boolean; has_wa: boolean }>(sql`
    select l.status::text as status, l.temperature::text as temperature, l.intent::text as intent, l.score, l.is_nri, l.visits_count,
      floor(extract(epoch from (now() - coalesce(l.last_activity_at, l.created_at))) / 86400)::int as days,
      l.owner_user_id is not null as has_owner, c.primary_email is not null as has_email, coalesce(c.whatsapp_phone, c.primary_phone) is not null as has_wa
    from leads l join contacts c on c.id = l.contact_id where l.id = ${leadId}`);
  if (!r) return {};
  return {
    'lead.status': r.status, 'lead.temperature': r.temperature, 'lead.intent': r.intent, 'lead.score': r.score, 'lead.isNri': r.is_nri,
    'lead.visitsCount': r.visits_count, 'lead.daysSinceActivity': r.days, 'lead.hasOwner': r.has_owner, 'contact.hasEmail': r.has_email, 'contact.hasWhatsapp': r.has_wa,
  };
}

type StepOutput = Record<string, unknown>;

async function logOnTimeline(tx: Tx, run: RunRow, wf: WorkflowRow, text: string, body?: string) {
  const leadId = run.subjectType === 'lead' ? run.subjectId : null;
  const contactId = String(run.context.contactId ?? '') || null;
  await recordActivity(tx, {
    orgId: run.organisationId,
    type: 'system',
    subjectType: leadId ? 'lead' : 'contact',
    subjectId: leadId ?? contactId!,
    leadId,
    contactId,
    title: `Automation "${wf.name}": ${text}`,
    body: body ?? null,
    meta: { workflowId: wf.id, runId: run.id },
    refTable: 'workflow_runs',
    refId: run.id,
    touchLead: false,
  });
}

async function ownerOf(tx: Tx, leadId: string | null): Promise<string | null> {
  if (!leadId) return null;
  const [l] = await tx.select({ owner: leads.ownerUserId }).from(leads).where(eq(leads.id, leadId)).limit(1);
  return l?.owner ?? null;
}

async function runAction(tx: Tx, run: RunRow, wf: WorkflowRow, a: Partial<ActionConfig>, label: string): Promise<StepOutput> {
  const leadId = run.subjectType === 'lead' ? run.subjectId : null;
  const contactId = String(run.context.contactId ?? '');
  const orgId = run.organisationId;
  switch (a.type) {
    case 'send_template': {
      const [tpl] = await tx.select().from(messageTemplates).where(and(eq(messageTemplates.id, a.templateId ?? ''), isNull(messageTemplates.deletedAt))).limit(1);
      if (!tpl || tpl.approval !== 'approved') return { skipped: 'template_not_approved' };
      const channel = tpl.channel as 'whatsapp' | 'sms' | 'email';
      if (!wf.allowAutoSend) {
        // Messages need an explicit opt-in on the workflow. Until then, hand it to a person.
        const owner = await ownerOf(tx, leadId);
        if (!owner) return { skipped: 'auto_send_off_no_owner' };
        const [t] = await tx
          .insert(tasks)
          .values({ organisationId: orgId, type: 'follow_up', title: `Send "${tpl.name}" on ${channel === 'sms' ? 'SMS' : channel === 'email' ? 'email' : 'WhatsApp'}`, description: `Suggested by the automation "${wf.name}". Automatic sending is off for it.`, assigneeId: owner, leadId, contactId: contactId || null, dueAt: new Date(Date.now() + 2 * 3600_000), source: 'workflow' })
          .returning({ id: tasks.id });
        await logOnTimeline(tx, run, wf, `task to send ${tpl.name}`);
        return { held: true, taskId: t!.id };
      }
      const purpose = purposeOf(tpl);
      if (channel === 'sms') {
        const bad = validateSmsSend({ senderId: tpl.senderId, dltTemplateId: tpl.dltTemplateId, kind: purpose === 'marketing' ? 'promotional' : 'service_explicit' });
        if (bad) return { skipped: 'sms_not_registered', detail: bad };
        if (purpose === 'marketing' && !inPromotionalWindow()) return { skipped: 'outside_promotional_hours' };
      }
      const facts = await loadFacts(tx, channel, [contactId]);
      const f = facts.get(contactId);
      const ok = eligibilityOf(channel, purpose, f);
      if (!ok.ok) {
        await logOnTimeline(tx, run, wf, `did not send ${tpl.name} (${ok.reason.replace(/_/g, ' ')})`);
        return { skipped: ok.reason };
      }
      const owner = await ownerOf(tx, leadId);
      const base = await senderContext(tx, orgId, owner);
      const [lc] = leadId ? await tx.select({ code: leads.code }).from(leads).where(eq(leads.id, leadId)).limit(1) : [];
      const ctx: MergeContext = {
        ...base,
        'contact.firstName': f!.firstName ?? firstNameOf(f!.fullName),
        'contact.fullName': f!.fullName,
        'lead.code': lc?.code ?? null,
        unsubscribe: siteUrl(`/u/${unsubscribeToken({ orgId, contactId, channel })}`),
      };
      const body = renderTemplate(tpl.body, ctx, tpl.variables) + (tpl.footer ? `\n\n${tpl.footer}` : '');
      const res = await sendOutbound(tx, {
        orgId,
        actorUserId: owner,
        channel,
        contactId,
        leadId,
        address: f!.address!,
        body,
        subject: channel === 'email' ? renderTemplate(tpl.subject ?? tpl.name, ctx, tpl.variables) : undefined,
        html: channel === 'email' ? textToHtml(body) : undefined,
        templateId: tpl.id,
        templateName: tpl.name,
        templateParams: channel === 'whatsapp' ? templateParams(tpl.body, ctx, tpl.variables) : undefined,
        sms: channel === 'sms' ? { senderId: tpl.senderId!, dltTemplateId: tpl.dltTemplateId!, kind: purpose === 'marketing' ? 'promotional' : 'service_explicit' } : undefined,
      });
      return { messageId: res.messageId, status: res.status, channel };
    }
    case 'create_task': {
      const assignee = a.assignTo && a.assignTo !== 'owner' ? a.assignTo : await ownerOf(tx, leadId);
      if (!assignee) return { skipped: 'no_owner' };
      const [t] = await tx
        .insert(tasks)
        .values({ organisationId: orgId, type: a.taskType ?? 'follow_up', title: (a.title ?? 'Follow up').slice(0, 200), description: `Created by the automation "${wf.name}"`, assigneeId: assignee, leadId, contactId: contactId || null, dueAt: new Date(Date.now() + Math.max(0, Number(a.dueInHours ?? 0)) * 3600_000), source: 'workflow' })
        .returning({ id: tasks.id });
      await logOnTimeline(tx, run, wf, label);
      return { taskId: t!.id, assigneeId: assignee };
    }
    case 'assign': {
      if (!leadId || !a.userId) return { skipped: 'no_lead' };
      await tx.update(leads).set({ ownerUserId: a.userId, assignedAt: new Date(), updatedAt: new Date() }).where(eq(leads.id, leadId));
      await logOnTimeline(tx, run, wf, label);
      return { ownerUserId: a.userId };
    }
    case 'update_field': {
      if (!leadId) return { skipped: 'no_lead' };
      if (a.field === 'temperature' && ['hot', 'warm', 'cold'].includes(String(a.value))) {
        await tx.update(leads).set({ temperature: a.value as 'hot' | 'warm' | 'cold', updatedAt: new Date() }).where(eq(leads.id, leadId));
      } else if (a.field === 'status' && ['open', 'dormant', 'junk'].includes(String(a.value))) {
        await tx.update(leads).set({ status: a.value as 'open' | 'dormant' | 'junk', updatedAt: new Date() }).where(eq(leads.id, leadId));
      } else return { skipped: 'bad_field' };
      await logOnTimeline(tx, run, wf, label);
      return { field: a.field, value: a.value };
    }
    case 'webhook': {
      // Mock only: the payload is recorded here and nothing leaves the machine. Real delivery arrives with outbound webhooks.
      return { mock: true, url: a.url, payload: { event: run.context.event ?? null, leadId, contactId, workflowId: wf.id, runId: run.id } };
    }
    default:
      return { skipped: 'unknown_action' };
  }
}

async function step(tx: Tx, run: RunRow, nodeId: string, status: 'completed' | 'waiting' | 'failed', output: StepOutput, error?: string) {
  await tx.insert(workflowRunSteps).values({ organisationId: run.organisationId, runId: run.id, nodeId, status, output, error: error ?? null, finishedAt: status === 'waiting' ? null : new Date() });
}

export interface AdvanceResult { status: RunRow['status'] | 'busy' | 'missing'; wakeAt?: Date }

/** Executes a run until it waits, finishes or fails. Locks the row, so concurrent wake-ups are harmless. */
export async function advanceRun(orgId: string, runId: string, now: Date = new Date()): Promise<AdvanceResult> {
  const res = await withOrg({ orgId }, async (tx): Promise<AdvanceResult> => {
    const [run] = (await tx.execute(sql`select id from workflow_runs where id = ${runId} for update skip locked`)) as unknown as { id: string }[];
    if (!run) return { status: 'busy' };
    const [r] = await tx.select().from(workflowRuns).where(eq(workflowRuns.id, runId)).limit(1);
    if (!r) return { status: 'missing' };
    if (r.status !== 'running' && r.status !== 'waiting') return { status: r.status };
    if (r.nextWakeAt && r.nextWakeAt.getTime() > now.getTime() + 1000) return { status: r.status, wakeAt: r.nextWakeAt };
    const [wf] = await tx.select().from(workflows).where(eq(workflows.id, r.workflowId)).limit(1);
    const finish = async (status: 'completed' | 'failed' | 'cancelled', error?: string): Promise<AdvanceResult> => {
      await tx.update(workflowRuns).set({ status, finishedAt: new Date(), nextWakeAt: null, error: error ?? null, updatedAt: new Date() }).where(eq(workflowRuns.id, r.id));
      return { status };
    };
    if (!wf || wf.deletedAt || wf.status === 'archived') return finish('cancelled', 'The automation was removed');
    if (wf.status === 'paused') {
      // Paused workflows hold their runs; check again in an hour.
      const at = new Date(now.getTime() + 3600_000);
      await tx.update(workflowRuns).set({ status: 'waiting', nextWakeAt: at }).where(eq(workflowRuns.id, r.id));
      return { status: 'waiting', wakeAt: at };
    }
    const g = wf.graph;
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    let cur: string | null = r.currentNodeId;
    const ctx: Record<string, unknown> = { ...r.context };
    let facts: Facts | null = null;
    for (let i = 0; i < MAX_STEPS_PER_ADVANCE && cur; i++) {
      const node = byId.get(cur);
      if (!node) return finish('failed', 'A step of this automation was deleted while the run was on it');
      const c = node.config as Record<string, unknown>;
      try {
        if (node.kind === 'trigger') {
          cur = nextNodeId(g, node.id);
        } else if (node.kind === 'wait') {
          if (ctx.waitingOn === node.id) {
            delete ctx.waitingOn;
            await tx.update(workflowRunSteps).set({ status: 'completed', finishedAt: new Date() }).where(and(eq(workflowRunSteps.runId, r.id), eq(workflowRunSteps.nodeId, node.id), eq(workflowRunSteps.status, 'waiting')));
            cur = nextNodeId(g, node.id);
          } else {
            const at = new Date(now.getTime() + waitSeconds(c as Partial<WaitConfig>) * 1000);
            ctx.waitingOn = node.id;
            await step(tx, r, node.id, 'waiting', { until: at.toISOString() });
            await tx.update(workflowRuns).set({ status: 'waiting', currentNodeId: node.id, nextWakeAt: at, context: ctx, updatedAt: new Date() }).where(eq(workflowRuns.id, r.id));
            return { status: 'waiting', wakeAt: at };
          }
        } else if (node.kind === 'condition') {
          facts ??= await loadFactsFor(tx, r);
          const yes = evaluateCondition(c as Partial<ConditionConfig>, facts);
          await step(tx, r, node.id, 'completed', { result: yes ? 'yes' : 'no' });
          cur = nextNodeId(g, node.id, yes ? 'yes' : 'no');
        } else if (node.kind === 'branch') {
          const side = branchSide(r.id, c as Partial<BranchConfig>);
          await step(tx, r, node.id, 'completed', { side });
          cur = nextNodeId(g, node.id, side);
        } else if (node.kind === 'action') {
          const out = await runAction(tx, r, wf, c as Partial<ActionConfig>, describeNode(node));
          await step(tx, r, node.id, 'completed', out);
          if ((c as Partial<ActionConfig>).type === 'update_field') facts = null;
          cur = nextNodeId(g, node.id);
        } else {
          await step(tx, r, node.id, 'completed', { skipped: 'ai_not_available' });
          cur = nextNodeId(g, node.id);
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message.slice(0, 300) : 'Step failed';
        await step(tx, r, node.id, 'failed', {}, msg);
        return finish('failed', msg);
      }
    }
    if (cur) {
      // Long chain: save progress and continue in a fresh job.
      await tx.update(workflowRuns).set({ status: 'running', currentNodeId: cur, nextWakeAt: now, context: ctx, updatedAt: new Date() }).where(eq(workflowRuns.id, r.id));
      return { status: 'running', wakeAt: now };
    }
    await tx.update(workflowRuns).set({ context: ctx, currentNodeId: null }).where(eq(workflowRuns.id, r.id));
    return finish('completed');
  });
  if (res.wakeAt && (res.status === 'waiting' || res.status === 'running')) await scheduleWake(orgId, runId, res.wakeAt.getTime() > Date.now() ? res.wakeAt : undefined);
  return res;
}

export async function cancelRuns(tx: Tx, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const r = await tx
    .update(workflowRuns)
    .set({ status: 'cancelled', finishedAt: new Date(), nextWakeAt: null })
    .where(and(inArray(workflowRuns.id, ids), inArray(workflowRuns.status, ['running', 'waiting'])))
    .returning({ id: workflowRuns.id });
  return r.length;
}
