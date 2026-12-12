// Stage move core, inside an org-scoped transaction. Used by the changeStage action and by other modules
// (lead record, routing, imports) that need to move a lead without the action wrapper.
import 'server-only';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { activities, leads, lostReasons, stageHistory, stages, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { scopeWhere } from '@/lib/rbac';
import { ActionError } from '@/lib/action';
import type { LeadFieldSnapshot } from './fields';
import type { ChangeStageInput, StageFieldsPatch } from './schema';
import { checkMove, statusForStage, type LeadStatus } from './service';

export interface MoveResult {
  changed: boolean;
  leadId: string;
  leadCode: string;
  leadName: string;
  pipelineId: string;
  fromStageId: string;
  fromStageName: string;
  toStageId: string;
  toStageKey: string;
  toStageName: string;
  toCategory: 'open' | 'won' | 'lost';
  version: number;
  staleVersion: boolean;
  actorName: string;
}

function applyPatch(base: LeadFieldSnapshot, p: StageFieldsPatch | undefined): LeadFieldSnapshot {
  if (!p) return base;
  const custom = { ...(base.customFields ?? {}) };
  if (p.tokenAmountPaise !== undefined) custom.tokenAmountPaise = p.tokenAmountPaise;
  if (p.dealValuePaise !== undefined) custom.dealValuePaise = p.dealValuePaise;
  return {
    ...base,
    ...(p.budgetMaxPaise !== undefined ? { budgetMaxPaise: p.budgetMaxPaise } : {}),
    ...(p.rentMaxPaise !== undefined ? { rentMaxPaise: p.rentMaxPaise } : {}),
    ...(p.microMarketIds !== undefined ? { microMarketIds: p.microMarketIds } : {}),
    ...(p.bhkMin !== undefined ? { bhkMin: p.bhkMin } : {}),
    ...(p.bhkMax !== undefined ? { bhkMax: p.bhkMax } : {}),
    ...(p.nextFollowUpAt !== undefined ? { nextFollowUpAt: p.nextFollowUpAt } : {}),
    ...(p.moveInBy !== undefined ? { moveInBy: p.moveInBy } : {}),
    ...(p.possession !== undefined ? { possession: p.possession } : {}),
    ...(p.financing !== undefined ? { financing: p.financing } : {}),
    ...(p.ownerUserId !== undefined ? { ownerUserId: p.ownerUserId } : {}),
    customFields: custom,
  };
}

export async function moveLeadToStage(tx: Tx, session: Session, input: ChangeStageInput): Promise<MoveResult> {
  const scope = scopeWhere(session, 'leads', 'edit', leads.ownerUserId);
  const [row] = await tx
    .select({
      lead: leads,
      contactName: sql<string>`(select full_name from contacts where id = ${leads.contactId})`,
    })
    .from(leads)
    .where(and(eq(leads.id, input.leadId), isNull(leads.deletedAt), scope ?? sql`true`))
    .for('update')
    .limit(1);
  if (!row) throw new ActionError('Lead not found, or you cannot edit it');
  const lead = row.lead;

  const allStages = await tx.select().from(stages).where(and(eq(stages.pipelineId, lead.pipelineId), isNull(stages.deletedAt)));
  const from = allStages.find((s) => s.id === lead.stageId);
  const to = allStages.find((s) => s.id === input.toStageId);
  if (!to) throw new ActionError('That stage belongs to a different pipeline');

  const snapshot = applyPatch(
    {
      intent: lead.intent,
      segment: lead.segment,
      propertyTypes: lead.propertyTypes,
      bhkMin: lead.bhkMin,
      bhkMax: lead.bhkMax,
      budgetMaxPaise: lead.budgetMaxPaise,
      rentMaxPaise: lead.rentMaxPaise,
      microMarketIds: lead.microMarketIds,
      nextFollowUpAt: lead.nextFollowUpAt,
      moveInBy: lead.moveInBy,
      possession: lead.possession,
      financing: lead.financing,
      ownerUserId: lead.ownerUserId,
      customFields: lead.customFields,
    },
    input.fields,
  );

  const check = checkMove({
    fromStageId: lead.stageId,
    to: { ...to, requiredFields: input.undo ? [] : to.requiredFields },
    leadPipelineId: lead.pipelineId,
    lead: snapshot,
    lostReasonId: input.lostReasonId ?? null,
  });
  if (!check.ok) {
    throw new ActionError(check.message, check.missing ? { missing: check.missing.map((m) => m.key) } : { lostReasonId: [check.message] });
  }

  const [actor] = await tx.select({ name: users.fullName }).from(users).where(eq(users.id, session.userId)).limit(1);
  const base: MoveResult = {
    changed: false,
    leadId: lead.id,
    leadCode: lead.code,
    leadName: row.contactName,
    pipelineId: lead.pipelineId,
    fromStageId: lead.stageId,
    fromStageName: from?.name ?? '',
    toStageId: to.id,
    toStageKey: to.key,
    toStageName: to.name,
    toCategory: to.category,
    version: lead.version,
    staleVersion: input.expectedVersion !== undefined && input.expectedVersion !== lead.version,
    actorName: actor?.name ?? session.fullName,
  };
  if (check.noop && !input.fields) return base;

  if (to.category === 'lost' && input.lostReasonId) {
    const [reason] = await tx.select({ id: lostReasons.id }).from(lostReasons).where(and(eq(lostReasons.id, input.lostReasonId), isNull(lostReasons.deletedAt))).limit(1);
    if (!reason) throw new ActionError('Pick a valid lost reason', { lostReasonId: ['Unknown reason'] });
  }

  const now = new Date();
  const p = input.fields ?? {};
  const set: Partial<typeof leads.$inferInsert> = {
    stageId: to.id,
    status: statusForStage(to, lead.status as LeadStatus),
    version: lead.version + 1,
    lastActivityAt: now,
    updatedBy: session.userId,
  };
  if (p.budgetMaxPaise !== undefined) set.budgetMaxPaise = p.budgetMaxPaise;
  if (p.rentMaxPaise !== undefined) set.rentMaxPaise = p.rentMaxPaise;
  if (p.microMarketIds !== undefined) set.microMarketIds = p.microMarketIds;
  if (p.bhkMin !== undefined) set.bhkMin = p.bhkMin;
  if (p.bhkMax !== undefined) set.bhkMax = p.bhkMax;
  if (p.nextFollowUpAt !== undefined) set.nextFollowUpAt = p.nextFollowUpAt ? new Date(p.nextFollowUpAt) : null;
  if (p.moveInBy !== undefined) set.moveInBy = p.moveInBy;
  if (p.possession !== undefined) set.possession = p.possession;
  if (p.financing !== undefined) set.financing = p.financing;
  if (p.ownerUserId !== undefined) set.ownerUserId = p.ownerUserId;
  if (p.tokenAmountPaise !== undefined || p.dealValuePaise !== undefined) set.customFields = snapshot.customFields ?? {};
  if (to.category === 'won') {
    set.wonAt = now;
    set.lostAt = null;
    set.lostReasonId = null;
    set.lostNote = null;
  } else if (to.category === 'lost') {
    set.lostAt = now;
    set.lostReasonId = input.lostReasonId ?? null;
    set.lostNote = input.note ?? null;
    set.wonAt = null;
  } else {
    set.wonAt = null;
    set.lostAt = null;
    set.lostReasonId = null;
    set.lostNote = null;
  }
  const [updated] = await tx.update(leads).set(set).where(eq(leads.id, lead.id)).returning({ version: leads.version });

  if (!check.noop) {
    const wf = await import('@/modules/workflows');
    await wf.emitEvent(tx, session.orgId, { type: 'stage_changed', leadId: lead.id, data: { stageId: to.id, fromStageId: lead.stageId } });
    if (to.category === 'won') await wf.emitEvent(tx, session.orgId, { type: 'deal_won', leadId: lead.id, data: { stageId: to.id } });
    const [prev] = await tx
      .select({ at: stageHistory.createdAt })
      .from(stageHistory)
      .where(and(eq(stageHistory.leadId, lead.id), eq(stageHistory.toStageId, lead.stageId)))
      .orderBy(desc(stageHistory.createdAt))
      .limit(1);
    const enteredAt = prev?.at ?? lead.createdAt;
    await tx.insert(stageHistory).values({
      organisationId: session.orgId,
      leadId: lead.id,
      fromStageId: lead.stageId,
      toStageId: to.id,
      secondsInPrevious: Math.max(0, Math.round((now.getTime() - new Date(enteredAt).getTime()) / 1000)),
      note: input.note ?? null,
      createdBy: session.userId,
    });
    await tx.insert(activities).values({
      organisationId: session.orgId,
      type: 'stage_change',
      subjectType: 'lead',
      subjectId: lead.id,
      leadId: lead.id,
      contactId: lead.contactId,
      actorUserId: session.userId,
      title: `Moved from ${from?.name ?? 'start'} to ${to.name}${input.undo ? ' (undo)' : ''}`,
      body: input.note ?? null,
      meta: { fromStageId: lead.stageId, toStageId: to.id, lostReasonId: input.lostReasonId ?? null, undo: !!input.undo },
      createdBy: session.userId,
    });
  }
  return { ...base, changed: !check.noop, version: updated!.version };
}
