'use server';
// Routing rule actions plus the "Test a lead" simulator (no writes) and a manual reassign for the leads screens.
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { leads, organisations, routingRules } from '@/db/schema';
import { action } from '@/lib/action';
import { reassignLead } from './engine';
import { assignStats, loadCalendar, loadCandidates, loadRules, loadStates, routingOptions } from './queries';
import { defaultsInput, ruleInput, simulateInput } from './schema';
import { evaluate } from './service';
import { slaDueAt } from './sla';
import type { LeadFacts, Rule } from './types';

const TAGS = ['routing'];

function toRow(input: z.infer<typeof ruleInput>) {
  return {
    name: input.name,
    isActive: input.isActive,
    conditions: input.conditions,
    strategy: input.strategy,
    targetUserId: input.targetUserId ?? null,
    targetTeamId: input.targetTeamId ?? null,
    targetUserIds: input.targetUserIds,
    weights: input.weights ?? null,
    respectAvailability: input.respectAvailability,
    stickiness: input.stickiness,
    capPerUser: input.capPerUser ?? null,
    fallbackUserId: input.fallbackUserId ?? null,
    slaMinutes: input.slaMinutes ?? null,
  };
}

export const saveRule = action(
  { module: 'routing', perm: 'edit', input: ruleInput, audit: { action: 'update', entityType: 'routing_rules' }, tags: TAGS },
  async ({ tx, session, input, setAudit }) => {
    let id = input.id;
    if (id) {
      await tx.update(routingRules).set({ ...toRow(input), updatedAt: new Date(), updatedBy: session.userId }).where(eq(routingRules.id, id));
    } else {
      const [{ max } = { max: 0 }] = await tx
        .select({ max: sql<number>`coalesce(max(${routingRules.priority}), 0)::int` })
        .from(routingRules)
        .where(isNull(routingRules.deletedAt));
      const [row] = await tx
        .insert(routingRules)
        .values({ ...toRow(input), organisationId: session.orgId, priority: Number(max) + 10, createdBy: session.userId })
        .returning({ id: routingRules.id });
      id = row!.id;
      setAudit({ summary: `Created routing rule "${input.name}"` });
    }
    return { id, stats: await assignStats(tx) };
  },
);

export const reorderRules = action(
  { module: 'routing', perm: 'edit', input: z.object({ ids: z.array(z.string().uuid()).min(1).max(500) }), audit: { action: 'update', entityType: 'routing_rules' }, tags: TAGS },
  async ({ tx, input, setAudit }) => {
    for (const [i, id] of input.ids.entries()) {
      await tx.update(routingRules).set({ priority: (i + 1) * 10 }).where(eq(routingRules.id, id));
    }
    setAudit({ summary: 'Reordered routing rules' });
    return { count: input.ids.length };
  },
);

export const toggleRule = action(
  { module: 'routing', perm: 'edit', input: z.object({ id: z.string().uuid(), isActive: z.boolean() }), audit: { action: 'update', entityType: 'routing_rules' }, tags: TAGS },
  async ({ tx, input }) => {
    await tx.update(routingRules).set({ isActive: input.isActive, updatedAt: new Date() }).where(eq(routingRules.id, input.id));
    return { id: input.id };
  },
);

export const setRuleDeleted = action(
  { module: 'routing', perm: 'edit', input: z.object({ id: z.string().uuid(), deleted: z.boolean() }), audit: { action: 'delete', entityType: 'routing_rules' }, tags: TAGS },
  async ({ tx, input }) => {
    await tx.update(routingRules).set({ deletedAt: input.deleted ? new Date() : null }).where(eq(routingRules.id, input.id));
    return { id: input.id };
  },
);

export const saveRoutingDefaults = action(
  { module: 'routing', perm: 'edit', input: defaultsInput, audit: { action: 'update', entityType: 'organisations' }, tags: TAGS },
  async ({ tx, session, input }) => {
    await tx
      .update(organisations)
      .set({ settings: sql`jsonb_set(coalesce(${organisations.settings}, '{}'::jsonb), '{routing}', ${JSON.stringify(input)}::jsonb, true)` })
      .where(eq(organisations.id, session.orgId));
    return input;
  },
);

export interface SimulationResult {
  userId: string | null;
  userName: string | null;
  ruleId: string | null;
  ruleName: string | null;
  reason: string;
  explanation: string[];
  slaDueAt: string | null;
  ms: number;
}

/** "Test a lead": runs the real evaluator against saved rules (plus an unsaved draft) without writing anything. */
export const simulateRouting = action({ module: 'routing', perm: 'view', input: simulateInput }, async ({ tx, session, input }) => {
  const t0 = performance.now();
  const at = input.at ? new Date(input.at) : new Date();
  const [saved, candidates, states, { cal, settings }, opts] = [
    await loadRules(tx),
    await loadCandidates(tx),
    await loadStates(tx),
    await loadCalendar(tx, session.orgId, at),
    await routingOptions(tx),
  ];
  let rules: Rule[] = saved;
  if (input.draft) {
    const d = input.draft;
    const draftRule: Rule = {
      id: d.id ?? 'draft',
      priority: d.id ? (saved.find((r) => r.id === d.id)?.priority ?? -1) : -1,
      ...toRow(d),
      conditions: d.conditions,
      targetUserIds: d.targetUserIds,
      escalation: [],
    } as Rule;
    rules = [draftRule, ...saved.filter((r) => r.id !== d.id)];
  }
  const source = opts.sources.find((s) => s.id === input.sourceId);
  const facts: LeadFacts = {
    sourceId: input.sourceId ?? null,
    sourceKey: source?.key ?? null,
    sourceName: source?.name ?? null,
    campaignId: null,
    intent: input.intent ?? null,
    microMarketIds: input.microMarketId ? [input.microMarketId] : [],
    projectIds: [],
    budgetPaise: input.budgetPaise ?? null,
    language: input.language ?? null,
    isNri: input.isNri ?? false,
    at,
  };
  const d = evaluate({
    rules,
    facts,
    candidates,
    previousOwnerId: null,
    states,
    orgFallbackUserId: settings.fallbackUserId,
    orgSlaMinutes: settings.slaMinutes,
    labels: {
      microMarkets: Object.fromEntries(opts.microMarkets.map((m) => [m.id, m.name])),
      sources: Object.fromEntries(opts.sources.map((s) => [s.id, s.name])),
    },
  });
  const due = d.userId && d.slaMinutes ? slaDueAt(cal, at, d.slaMinutes) : null;
  const result: SimulationResult = {
    userId: d.userId,
    userName: d.userId ? (candidates.find((c) => c.id === d.userId)?.name ?? null) : null,
    ruleId: d.ruleId === 'draft' ? null : d.ruleId,
    ruleName: d.ruleName,
    reason: d.reason,
    explanation: d.explanation,
    slaDueAt: due?.toISOString() ?? null,
    ms: Math.round((performance.now() - t0) * 10) / 10,
  };
  return result;
});

/** Manual reassign from the leads list or record (C1/C2). toUserId null makes the lead an orphan. */
export const reassignLeads = action(
  {
    module: 'leads',
    perm: 'assign',
    input: z.object({ leadIds: z.array(z.string().uuid()).min(1).max(500), toUserId: z.string().uuid().nullable(), note: z.string().max(300).optional() }),
    audit: { action: 'update', entityType: 'leads' },
    tags: ['leads'],
  },
  async ({ tx, session, input, setAudit }) => {
    const rows = await tx.select({ id: leads.id }).from(leads).where(and(inArray(leads.id, input.leadIds), isNull(leads.deletedAt))).orderBy(asc(leads.createdAt));
    for (const r of rows) {
      await reassignLead(tx, {
        orgId: session.orgId,
        leadId: r.id,
        toUserId: input.toUserId,
        reason: rows.length > 1 ? 'bulk' : 'manual',
        note: input.note,
        actorUserId: session.userId,
      });
    }
    setAudit({ summary: `Reassigned ${rows.length} lead${rows.length === 1 ? '' : 's'}` });
    return { count: rows.length };
  },
);

export const routingStats = action({ module: 'routing', perm: 'view', input: z.object({}) }, async ({ tx }) => assignStats(tx));
