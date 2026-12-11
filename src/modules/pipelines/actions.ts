'use server';
// Pipeline mutations. Board moves are optimistic on the client; this confirms, records history and fans out.
import { after } from 'next/server';
import { and, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { leads, lostReasons, pipelines, stages, tasks, visits } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can, scopeWhere } from '@/lib/rbac';
import { publish, topics } from '@/lib/realtime/server';
import { runStageHooks } from './hooks';
import { moveLeadToStage, type MoveResult } from './move';
import { boardCard, boardData, calendarItems, listLostReasons, listPipelines } from './queries';
import { changeStageInput, lostReasonsInput, rescheduleInput, savePipelineInput } from './schema';
import type { BoardCard, BoardData, CalendarItem, LostReasonDTO, PipelineDTO } from './types';

export interface LeadMovedEvent {
  leadId: string;
  code: string;
  name: string;
  pipelineId: string;
  fromStageId: string;
  toStageId: string;
  toStageName: string;
  version: number;
  by: { id: string; name: string };
  undo: boolean;
}

/** Move a lead to a stage. Errors carry fieldErrors.missing (required field keys) or fieldErrors.lostReasonId. */
export const changeStage = action(
  { module: 'leads', perm: 'edit', input: changeStageInput, audit: { action: 'update', entityType: 'leads' } },
  async ({ tx, session, input, setAudit }): Promise<MoveResult> => {
    const res = await moveLeadToStage(tx, session, input);
    setAudit({
      entityId: res.leadId,
      summary: res.changed ? `Stage: ${res.fromStageName} to ${res.toStageName}` : 'Stage fields updated',
      changes: { stage: { from: res.fromStageName, to: res.toStageName } },
    });
    if (res.changed || input.fields) {
      const ev: LeadMovedEvent = {
        leadId: res.leadId,
        code: res.leadCode,
        name: res.leadName,
        pipelineId: res.pipelineId,
        fromStageId: res.fromStageId,
        toStageId: res.toStageId,
        toStageName: res.toStageName,
        version: res.version,
        by: { id: session.userId, name: res.actorName },
        undo: !!input.undo,
      };
      after(async () => {
        await Promise.allSettled([
          publish(topics.board(session.orgId, res.pipelineId), 'lead.moved', ev),
          publish(topics.orgLeads(session.orgId), 'lead.moved', ev),
          publish(topics.lead(res.leadId), 'lead.moved', ev),
        ]);
        if (res.changed) {
          await runStageHooks({
            orgId: session.orgId,
            leadId: res.leadId,
            pipelineId: res.pipelineId,
            fromStageId: res.fromStageId,
            toStageId: res.toStageId,
            toStageKey: res.toStageKey,
            toCategory: res.toCategory,
            actorUserId: session.userId,
            at: Date.now(),
          });
        }
      });
    }
    return res;
  },
);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tells other viewers of a board which card this user is dragging (null when the drag ends). Fire and forget. */
export async function announceDrag(pipelineId: string, leadId: string | null): Promise<void> {
  const session = await requireSession();
  if (!can(session, 'leads', 'edit')) return;
  if (!UUID_RE.test(pipelineId) || (leadId !== null && !UUID_RE.test(leadId))) return;
  await publish(topics.board(session.orgId, pipelineId), 'card.dragging', {
    leadId,
    by: { id: session.userId, name: session.fullName },
  });
}

export async function fetchBoard(pipelineId: string | null): Promise<BoardData | null> {
  const session = await requireSession();
  if (!can(session, 'leads', 'view')) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => boardData(tx, session, pipelineId));
}

export async function fetchBoardCard(leadId: string): Promise<(BoardCard & { pipelineId: string }) | null> {
  const session = await requireSession();
  if (!can(session, 'leads', 'view') || typeof leadId !== 'string' || leadId.length > 40) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => boardCard(tx, session, leadId));
}

export async function fetchPipelines(): Promise<{ pipelines: PipelineDTO[]; lostReasons: LostReasonDTO[] }> {
  const session = await requireSession();
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => ({
    pipelines: await listPipelines(tx),
    lostReasons: await listLostReasons(tx, true),
  }));
}

export async function fetchCalendar(fromIso: string, toIso: string, mineOnly: boolean): Promise<CalendarItem[]> {
  const session = await requireSession();
  const from = new Date(fromIso);
  const to = new Date(toIso);
  if (Number.isNaN(+from) || Number.isNaN(+to) || +to - +from > 1000 * 60 * 60 * 24 * 62) return [];
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) =>
    calendarItems(tx, session, from.toISOString(), to.toISOString(), mineOnly),
  );
}

/** Create or update a pipeline with its stages in display order. */
export const savePipeline = action(
  { module: 'settings', perm: 'edit', input: savePipelineInput, audit: { action: 'update', entityType: 'pipelines' } },
  async ({ tx, session, input, setAudit }) => {
    let pipelineId = input.id;
    if (pipelineId) {
      const [p] = await tx.select({ id: pipelines.id }).from(pipelines).where(and(eq(pipelines.id, pipelineId), isNull(pipelines.deletedAt))).limit(1);
      if (!p) throw new ActionError('Pipeline not found');
      await tx
        .update(pipelines)
        .set({ name: input.name, dealType: input.dealType, revivalRules: { reopenOnEnquiry: input.revivalRules.reopenOnEnquiry, ...(input.revivalRules.dormantAfterDays ? { dormantAfterDays: input.revivalRules.dormantAfterDays } : {}) }, updatedBy: session.userId })
        .where(eq(pipelines.id, pipelineId));
    } else {
      const [{ c } = { c: 0 }] = await tx.select({ c: sql<number>`count(*)::int` }).from(pipelines).where(isNull(pipelines.deletedAt));
      const [p] = await tx
        .insert(pipelines)
        .values({ organisationId: session.orgId, name: input.name, dealType: input.dealType, position: c, revivalRules: { reopenOnEnquiry: input.revivalRules.reopenOnEnquiry }, createdBy: session.userId, updatedBy: session.userId })
        .returning({ id: pipelines.id });
      pipelineId = p!.id;
    }

    const existing = await tx.select({ id: stages.id, key: stages.key }).from(stages).where(and(eq(stages.pipelineId, pipelineId), isNull(stages.deletedAt)));
    const keepIds = input.stages.map((s) => s.id).filter((x): x is string => !!x);
    const removed = existing.filter((s) => !keepIds.includes(s.id));
    if (removed.length) {
      const [{ c } = { c: 0 }] = await tx
        .select({ c: sql<number>`count(*)::int` })
        .from(leads)
        .where(and(inArray(leads.stageId, removed.map((r) => r.id)), isNull(leads.deletedAt)));
      if (c > 0) throw new ActionError(`${c} leads are still in a stage you removed. Move them first, or switch the stage off instead.`);
      await tx.update(stages).set({ deletedAt: new Date(), key: sql`${stages.key} || '_archived_' || extract(epoch from now())::bigint`, updatedBy: session.userId }).where(inArray(stages.id, removed.map((r) => r.id)));
    }
    const usedKeys = new Set(existing.filter((s) => keepIds.includes(s.id)).map((s) => s.key));
    // Two passes so reordering never trips the (pipeline, key) unique index: park positions first.
    await tx.update(stages).set({ position: sql`${stages.position} + 1000` }).where(and(eq(stages.pipelineId, pipelineId), isNull(stages.deletedAt)));
    for (const [i, s] of input.stages.entries()) {
      const values = {
        name: s.name,
        category: s.category,
        position: i,
        probability: s.probability,
        color: s.color ?? null,
        requiredFields: s.requiredFields,
        slaMinutes: s.slaMinutes ?? null,
        isActive: s.isActive,
        updatedBy: session.userId,
      };
      if (s.id) {
        await tx.update(stages).set(values).where(and(eq(stages.id, s.id), eq(stages.pipelineId, pipelineId)));
      } else {
        let key = s.key ?? s.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
        if (!/^[a-z]/.test(key)) key = `s_${key}`;
        let k = key;
        for (let n = 2; usedKeys.has(k); n++) k = `${key}_${n}`;
        usedKeys.add(k);
        await tx.insert(stages).values({ organisationId: session.orgId, pipelineId, key: k, ...values, createdBy: session.userId });
      }
    }
    setAudit({ entityId: pipelineId, summary: `${input.id ? 'Updated' : 'Created'} pipeline ${input.name} (${input.stages.length} stages)` });
    return { id: pipelineId };
  },
);

export const saveLostReasons = action(
  { module: 'settings', perm: 'edit', input: lostReasonsInput, audit: { action: 'update', entityType: 'lost_reasons' } },
  async ({ tx, session, input, setAudit }) => {
    const keep = input.reasons.map((r) => r.id).filter((x): x is string => !!x);
    await tx
      .update(lostReasons)
      .set({ isActive: false, updatedBy: session.userId })
      .where(and(isNull(lostReasons.deletedAt), keep.length ? notInArray(lostReasons.id, keep) : sql`true`));
    for (const [i, r] of input.reasons.entries()) {
      if (r.id) {
        await tx.update(lostReasons).set({ name: r.name, dealTypes: r.dealTypes, isActive: r.isActive, position: i, updatedBy: session.userId }).where(eq(lostReasons.id, r.id));
      } else {
        await tx.insert(lostReasons).values({ organisationId: session.orgId, name: r.name, dealTypes: r.dealTypes, isActive: r.isActive, position: i, createdBy: session.userId, updatedBy: session.userId });
      }
    }
    setAudit({ entityId: null, summary: `Lost reasons saved (${input.reasons.length})` });
    return { count: input.reasons.length };
  },
);

/** Drag to reschedule on the calendar. Each kind checks its own module and scope. */
export const rescheduleItem = action(
  { module: 'tasks', perm: 'view', input: rescheduleInput, audit: { action: 'update', entityType: 'calendar' } },
  async ({ tx, session, input, setAudit }) => {
    const at = new Date(input.start);
    if (input.kind === 'task') {
      if (!can(session, 'tasks', 'edit')) throw new ActionError('You cannot edit tasks');
      const scope = scopeWhere(session, 'tasks', 'edit', tasks.assigneeId);
      const r = await tx.update(tasks).set({ dueAt: at, updatedBy: session.userId }).where(and(eq(tasks.id, input.id), eq(tasks.status, 'open'), scope ?? sql`true`)).returning({ id: tasks.id });
      if (!r.length) throw new ActionError('Task not found or already done');
    } else if (input.kind === 'visit') {
      if (!can(session, 'visits', 'edit')) throw new ActionError('You cannot edit visits');
      const scope = scopeWhere(session, 'visits', 'edit', visits.agentUserId);
      const [v] = await tx.select({ s: visits.scheduledStart, e: visits.scheduledEnd }).from(visits).where(and(eq(visits.id, input.id), eq(visits.status, 'scheduled'), scope ?? sql`true`)).limit(1);
      if (!v) throw new ActionError('Visit not found or not scheduled');
      const dur = new Date(v.e).getTime() - new Date(v.s).getTime();
      await tx.update(visits).set({ scheduledStart: at, scheduledEnd: new Date(at.getTime() + dur), updatedBy: session.userId }).where(eq(visits.id, input.id));
    } else {
      if (!can(session, 'leads', 'edit')) throw new ActionError('You cannot edit leads');
      const scope = scopeWhere(session, 'leads', 'edit', leads.ownerUserId);
      const r = await tx.update(leads).set({ nextFollowUpAt: at, updatedBy: session.userId }).where(and(eq(leads.id, input.id), isNull(leads.deletedAt), scope ?? sql`true`)).returning({ id: leads.id });
      if (!r.length) throw new ActionError('Lead not found');
    }
    setAudit({ entityId: input.id, summary: `Rescheduled ${input.kind} to ${at.toISOString()}` });
    return { id: input.id, start: at.toISOString() };
  },
);
