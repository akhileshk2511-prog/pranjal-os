// Routing engine glue: load context, evaluate, persist round robin state, start the SLA clock, write the timeline.
// Used by the capture hook (src/modules/leads/assign.ts), the lead.route job, SLA reassignment and the simulator.
import 'server-only';
import { and, eq, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { activities, assignmentLog, leads } from '@/db/schema';
import { enqueue } from '@/lib/jobs';
import { toastUser } from '@/lib/realtime/server';
import { leadFacts, loadCalendar, loadCandidates, loadRules, loadStates, saveState } from './queries';
import { evaluate } from './service';
import { slaDueAt } from './sla';
import type { Candidate, Decision } from './types';

export interface RouteResult {
  decision: Decision;
  facts: NonNullable<Awaited<ReturnType<typeof leadFacts>>>;
  slaDue: Date | null;
  ms: number;
  candidates: Candidate[];
}

/** Decide only (no writes). previousOwnerId overrides what is stored on the lead (capture passes the prior lead's owner). */
export async function decideForLead(
  tx: Tx,
  orgId: string,
  leadId: string,
  opts: { previousOwnerId?: string | null; now?: Date; exclude?: string[] } = {},
): Promise<RouteResult | null> {
  const t0 = performance.now();
  const now = opts.now ?? new Date();
  const facts = await leadFacts(tx, leadId, now);
  if (!facts) return null;
  const [rules, candidatesAll, states, { cal, settings }] = [
    await loadRules(tx),
    await loadCandidates(tx),
    await loadStates(tx),
    await loadCalendar(tx, orgId, now),
  ];
  const candidates = opts.exclude?.length ? candidatesAll.filter((c) => !opts.exclude!.includes(c.id)) : candidatesAll;
  const decision = evaluate({
    rules,
    facts,
    candidates,
    previousOwnerId: opts.previousOwnerId ?? null,
    states,
    orgFallbackUserId: settings.fallbackUserId,
    orgSlaMinutes: settings.slaMinutes,
  });
  const slaDue = decision.userId && decision.slaMinutes ? slaDueAt(cal, now, decision.slaMinutes) : null;
  return { decision, facts, slaDue, ms: performance.now() - t0, candidates };
}

/** Side effects of a decision that capture does not do itself: state, SLA clock, assignment timeline row, SLA job. */
export async function applyDecisionExtras(tx: Tx, orgId: string, leadId: string, r: RouteResult): Promise<void> {
  const { decision, slaDue } = r;
  if (decision.ruleId && decision.nextState) await saveState(tx, orgId, decision.ruleId, decision.nextState);
  if (slaDue) {
    await tx.update(leads).set({ slaDueAt: slaDue, slaBreached: false }).where(eq(leads.id, leadId));
  }
  const owner = decision.userId ? r.candidates.find((c) => c.id === decision.userId) : null;
  await tx.insert(activities).values({
    organisationId: orgId,
    type: 'assignment',
    subjectType: 'lead',
    subjectId: leadId,
    leadId,
    contactId: r.facts.contactId,
    title: owner ? `Assigned to ${owner.name}` : 'No one available: orphan lead',
    body: decision.explanation.join(' '),
    meta: { ruleId: decision.ruleId, ruleName: decision.ruleName, reason: decision.reason, strategy: decision.strategy, slaDueAt: slaDue?.toISOString() ?? null, ms: Math.round(r.ms) },
  });
  if (slaDue) scheduleSla(orgId, leadId, slaDue);
}

/** Fire and forget: the SLA job checks state when it runs, so a rolled back lead is a no-op. */
export function scheduleSla(orgId: string, leadId: string, at: Date, level = 1): void {
  void enqueue('lead.sla', { orgId, leadId, level }, { startAfter: at, singletonKey: `sla:${leadId}:${level}`, singletonSeconds: 60 }).catch((e: unknown) =>
    console.warn('[routing] could not schedule SLA job', e),
  );
}

/** Manual, bulk or SLA reassignment: owner, log, timeline, toast. Returns the new owner id. */
export async function reassignLead(
  tx: Tx,
  input: {
    orgId: string;
    leadId: string;
    toUserId: string | null;
    reason: 'manual' | 'sla_escalation' | 'bulk' | 'push_to_sales' | 'rule';
    note?: string;
    actorUserId?: string | null;
    ruleId?: string | null;
    restartSla?: { minutes: number; due: Date } | null;
  },
): Promise<{ fromUserId: string | null; toUserId: string | null }> {
  const [cur] = await tx
    .select({ ownerUserId: leads.ownerUserId, code: leads.code, createdAt: leads.createdAt })
    .from(leads)
    .where(and(eq(leads.id, input.leadId)))
    .limit(1);
  if (!cur) throw new Error('Lead not found');
  const now = new Date();
  await tx
    .update(leads)
    .set({
      ownerUserId: input.toUserId,
      assignedAt: now,
      timeToAssignSeconds: sql`coalesce(${leads.timeToAssignSeconds}, ${Math.round((now.getTime() - cur.createdAt.getTime()) / 1000)})`,
      ...(input.restartSla ? { slaDueAt: input.restartSla.due, slaBreached: false } : {}),
      updatedBy: input.actorUserId ?? null,
    })
    .where(eq(leads.id, input.leadId));
  await tx.insert(assignmentLog).values({
    organisationId: input.orgId,
    leadId: input.leadId,
    ruleId: input.ruleId ?? null,
    fromUserId: cur.ownerUserId,
    toUserId: input.toUserId,
    reason: input.reason,
    note: input.note ?? null,
    createdBy: input.actorUserId ?? null,
  });
  await tx.insert(activities).values({
    organisationId: input.orgId,
    type: 'assignment',
    subjectType: 'lead',
    subjectId: input.leadId,
    leadId: input.leadId,
    actorUserId: input.actorUserId ?? null,
    title: input.reason === 'sla_escalation' ? 'Reassigned after SLA breach' : 'Reassigned',
    body: input.note ?? null,
    meta: { from: cur.ownerUserId, to: input.toUserId, reason: input.reason },
  });
  if (input.toUserId && input.toUserId !== cur.ownerUserId) {
    void toastUser(input.toUserId, {
      title: `Lead ${cur.code} assigned to you`,
      description: input.note ?? undefined,
      tone: input.reason === 'sla_escalation' ? 'warning' : 'info',
    }).catch(() => {});
  }
  if (input.restartSla) scheduleSla(input.orgId, input.leadId, input.restartSla.due);
  return { fromUserId: cur.ownerUserId, toUserId: input.toUserId };
}
