// Gathers lead facts under RLS, asks the LLM adapter, and stores the answer as a draft ai_outputs row.
import 'server-only';
import { and, count, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { activities, aiOutputs, calls, contacts, leadSources, leads, matches, microMarkets, stages, tasks, visits } from '@/db/schema';
import { assertAiQuota, json, recordAiOutput } from '@/integrations/llm';
import { buildSummaryPrompt, mockSummary, SUMMARY_PROMPT_VERSION, SUMMARY_SYSTEM, summarySchema, type LeadFacts, type LeadSummaryOutput } from './logic';

export interface AiDraftDTO<T> {
  id: string;
  status: 'draft' | 'accepted' | 'edited' | 'rejected' | 'auto_applied';
  provider: string;
  model: string;
  createdAt: string;
  output: T;
}

export async function loadLeadFacts(tx: Tx, leadId: string, now: Date): Promise<LeadFacts | null> {
  const [l] = await tx
    .select({
      code: leads.code,
      firstName: contacts.firstName,
      fullName: contacts.fullName,
      dnd: contacts.dnd,
      intent: leads.intent,
      bhkMin: leads.bhkMin,
      bhkMax: leads.bhkMax,
      budgetMaxPaise: leads.budgetMaxPaise,
      rentMaxPaise: leads.rentMaxPaise,
      microMarketIds: leads.microMarketIds,
      stage: stages.name,
      stageCategory: stages.category,
      temperature: leads.temperature,
      source: leadSources.name,
      createdAt: leads.createdAt,
      lastActivityAt: leads.lastActivityAt,
    })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .innerJoin(stages, eq(stages.id, leads.stageId))
    .leftJoin(leadSources, eq(leadSources.id, leads.sourceId))
    .where(and(eq(leads.id, leadId), isNull(leads.deletedAt)))
    .limit(1);
  if (!l) return null;
  const [areas, recent, [callsRow], [visitsDone], [upcoming], [openTasks], [goodMatches]] = await Promise.all([
    l.microMarketIds.length ? tx.select({ name: microMarkets.name }).from(microMarkets).where(inArray(microMarkets.id, l.microMarketIds)) : Promise.resolve([]),
    tx
      .select({ type: activities.type, title: activities.title, at: activities.occurredAt })
      .from(activities)
      .where(and(eq(activities.leadId, leadId), isNull(activities.deletedAt), sql`${activities.type} <> 'ai'`))
      .orderBy(desc(activities.occurredAt))
      .limit(10),
    tx.select({ n: count() }).from(calls).where(and(eq(calls.leadId, leadId), gt(calls.talkSeconds, 0))),
    tx.select({ n: count() }).from(visits).where(and(eq(visits.leadId, leadId), eq(visits.status, 'completed'))),
    tx
      .select({ at: visits.scheduledStart })
      .from(visits)
      .where(and(eq(visits.leadId, leadId), inArray(visits.status, ['scheduled', 'confirmed', 'requested']), gt(visits.scheduledStart, now)))
      .orderBy(visits.scheduledStart)
      .limit(1),
    tx.select({ n: count() }).from(tasks).where(and(eq(tasks.leadId, leadId), eq(tasks.status, 'open'))),
    tx.select({ n: count() }).from(matches).where(and(eq(matches.leadId, leadId), inArray(matches.band, ['strong', 'good']), inArray(matches.status, ['new', 'shared', 'interested']))),
  ]);
  return {
    code: l.code,
    firstName: l.firstName ?? l.fullName.split(' ')[0] ?? null,
    intent: l.intent,
    bhkMin: l.bhkMin,
    bhkMax: l.bhkMax,
    budgetMaxPaise: l.budgetMaxPaise,
    rentMaxPaise: l.rentMaxPaise,
    areas: areas.map((a) => a.name),
    stage: l.stage,
    stageCategory: l.stageCategory,
    temperature: l.temperature,
    source: l.source,
    createdAt: l.createdAt,
    lastActivityAt: l.lastActivityAt,
    recent: recent.map((r) => ({ type: r.type, title: r.title, at: r.at })),
    callsConnected: callsRow?.n ?? 0,
    visitsDone: visitsDone?.n ?? 0,
    upcomingVisitAt: upcoming?.at ?? null,
    openTasks: openTasks?.n ?? 0,
    goodMatches: goodMatches?.n ?? 0,
    dnd: l.dnd,
  };
}

export async function generateLeadSummary(tx: Tx, o: { orgId: string; userId: string; leadId: string; now?: Date }): Promise<AiDraftDTO<LeadSummaryOutput>> {
  const now = o.now ?? new Date();
  const facts = await loadLeadFacts(tx, o.leadId, now);
  if (!facts) throw new Error('Lead not found');
  await assertAiQuota(tx, o.orgId, now);
  const r = await json(
    { task: 'lead_summary', promptVersion: SUMMARY_PROMPT_VERSION, system: SUMMARY_SYSTEM, prompt: buildSummaryPrompt(facts, now), maxTokens: 1500, effort: 'low' },
    { schema: summarySchema, mock: () => mockSummary(facts, now) },
  );
  const id = await recordAiOutput(tx, {
    orgId: o.orgId,
    userId: o.userId,
    kind: 'lead_summary',
    subjectType: 'lead',
    subjectId: o.leadId,
    usage: r,
    output: r.data,
    inputRefs: [{ table: 'leads', id: o.leadId, fields: ['requirement', 'stage', 'temperature', 'source'] }, { table: 'activities', id: o.leadId, fields: ['type', 'title', 'occurred_at'] }],
  });
  return { id, status: 'draft', provider: r.provider, model: r.model, createdAt: now.toISOString(), output: r.data };
}

/** Latest summary for the lead that has not been rejected. */
export async function latestLeadSummary(tx: Tx, leadId: string): Promise<AiDraftDTO<LeadSummaryOutput> | null> {
  const [row] = await tx
    .select({ id: aiOutputs.id, status: aiOutputs.status, provider: aiOutputs.provider, model: aiOutputs.model, createdAt: aiOutputs.createdAt, output: aiOutputs.output })
    .from(aiOutputs)
    .where(and(eq(aiOutputs.subjectType, 'lead'), eq(aiOutputs.subjectId, leadId), eq(aiOutputs.kind, 'lead_summary'), sql`${aiOutputs.status} <> 'rejected'`))
    .orderBy(desc(aiOutputs.createdAt))
    .limit(1);
  if (!row) return null;
  const parsed = summarySchema.safeParse(row.output);
  if (!parsed.success) return null;
  return { id: row.id, status: row.status, provider: row.provider, model: row.model, createdAt: row.createdAt.toISOString(), output: parsed.data };
}
