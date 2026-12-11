'use server';
// Leads list and new-lead mutations. Every write goes through action() (session, permission, zod, org tx, audit).
import { after } from 'next/server';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { activities, assignmentLog, contacts, leads, stages, taggings, tags, users } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can, fieldAccess, maskPhone, scopeWhere } from '@/lib/rbac';
import { publish, topics } from '@/lib/realtime/server';
import { runStageHooks } from '@/modules/pipelines/hooks';
import { moveLeadToStage } from '@/modules/pipelines/move';
import { captureLead } from './capture';
import { findDuplicates } from './dedupe';
import { mergeContacts, type MergeResult } from './merge';
import type { LeadsPage } from './list-types';
import { listLeadsPageTx } from './queries';
import {
  bulkReassignInput, bulkStageInput, bulkTagInput, duplicateCheckInput, exportLogInput, listPageInput, MERGE_FIELDS, mergeInput,
  newLeadInput, phoneDigits, reEngageInput, undoReassignInput,
} from './schema';

// ---------------------------------------------------------------------------------------------- reads

/** Next keyset page for the list's background loader. */
export async function fetchLeadsPage(raw: { cursor?: { createdAt: string; id: string } | null; limit?: number }): Promise<LeadsPage | null> {
  const session = await requireSession();
  if (!can(session, 'leads', 'view')) return null;
  const input = listPageInput.parse(raw);
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listLeadsPageTx(tx, session, input));
}

export interface DuplicateHit {
  contactId: string;
  name: string;
  phone: string | null;
  email: string | null;
  matchedOn: string[];
  score: number;
  roles: string[];
  lead: {
    id: string;
    code: string;
    status: string;
    stageName: string;
    ownerName: string | null;
    lastActivityAt: string | null;
    reEngagedCount: number;
    /** True when the current user may open the lead record. */
    canOpen: boolean;
  } | null;
}

/** Dedupe-as-you-type. Phone is normalised to 10 digits (+91), email exact, name by trigram similarity. */
export async function checkDuplicates(raw: { phone?: string; email?: string; name?: string }): Promise<DuplicateHit[]> {
  const session = await requireSession();
  if (!can(session, 'leads', 'create') && !can(session, 'leads', 'view')) return [];
  const input = duplicateCheckInput.parse(raw);
  const phoneOk = (input.phone ? phoneDigits(input.phone) : '').length >= 6;
  const emailOk = !!input.email && /.+@.+\..+/.test(input.email);
  const nameOk = (input.name ?? '').trim().length >= 4;
  if (!phoneOk && !emailOk && !nameOk) return [];
  const phoneRule = fieldAccess(session, 'contacts', 'primaryPhone');
  const visible = scopeWhere(session, 'leads', 'view', leads.ownerUserId);

  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const hits = await findDuplicates(tx, { phone: phoneOk ? input.phone : null, email: emailOk ? input.email : null, name: nameOk ? input.name : null }, 5);
    if (!hits.length) return [];
    const ids = hits.map((h) => h.contactId);
    const leadRows = await tx
      .select({
        id: leads.id,
        contactId: leads.contactId,
        code: leads.code,
        status: leads.status,
        stageName: stages.name,
        ownerName: users.fullName,
        lastActivityAt: leads.lastActivityAt,
        reEngagedCount: leads.reEngagedCount,
        canOpen: sql<boolean>`(${visible ?? sql`true`}) or ${leads.presalesUserId} = ${session.userId}`,
      })
      .from(leads)
      .innerJoin(stages, eq(stages.id, leads.stageId))
      .leftJoin(users, eq(users.id, leads.ownerUserId))
      .where(and(inArray(leads.contactId, ids), isNull(leads.deletedAt)))
      .orderBy(sql`case when ${leads.status} in ('new','open') then 0 else 1 end`, desc(leads.createdAt));
    return hits.map((h) => {
      const l = leadRows.find((r) => r.contactId === h.contactId);
      return {
        contactId: h.contactId,
        name: h.fullName,
        phone: phoneRule === 'hidden' ? null : phoneRule === 'masked' ? maskPhone(h.primaryPhone) : h.primaryPhone,
        email: h.primaryEmail,
        matchedOn: h.matchedOn,
        score: h.score,
        roles: h.roles,
        lead: l
          ? {
              id: l.id,
              code: l.code,
              status: l.status,
              stageName: l.stageName,
              ownerName: l.ownerName,
              lastActivityAt: l.lastActivityAt ? l.lastActivityAt.toISOString() : null,
              reEngagedCount: l.reEngagedCount,
              canOpen: !!l.canOpen,
            }
          : null,
      };
    });
  });
}

// ---------------------------------------------------------------------------------------------- create

export interface CreateLeadResult {
  leadId: string;
  leadCode: string;
  contactId: string;
  isNew: boolean;
  reEngaged: boolean;
  ownerUserId: string | null;
}

/** Manual add from the CRM. Goes through captureLead (dedupe, consent log, routing), then applies the requirement card. */
export const createLead = action(
  { module: 'leads', perm: 'create', input: newLeadInput, audit: { action: 'create', entityType: 'leads' } },
  async ({ tx, session, input, setAudit }): Promise<CreateLeadResult> => {
    const r = input.requirement;
    const cap = await captureLead({
      orgId: session.orgId,
      source: input.source,
      sourceDetail: input.subSource,
      kind: 'enquiry',
      name: input.name,
      phone: `+91${phoneDigits(input.phone)}`,
      email: input.email,
      message: input.note,
      intent: r.intent,
      consentSource: `crm_manual:${input.source}`.slice(0, 80),
      consent: {
        purposes: ['data_processing', 'transactional', 'calls', 'whatsapp'],
        noticeVersion: 'crm-v1',
        text: `Consent confirmed verbally to ${session.fullName} while adding the lead in the CRM`,
      },
    });
    const now = new Date();

    if (cap.isNew) {
      await tx
        .update(leads)
        .set({
          intent: r.intent,
          segment: r.segment,
          propertyTypes: r.propertyTypes,
          bhkMin: r.bhkMin ?? null,
          bhkMax: r.bhkMax ?? null,
          carpetMinSqft: r.carpetMinSqft ?? null,
          carpetMaxSqft: r.carpetMaxSqft ?? null,
          budgetMinPaise: r.budgetMinPaise ?? null,
          budgetMaxPaise: r.budgetMaxPaise ?? null,
          rentMaxPaise: r.rentMaxPaise ?? null,
          depositMaxPaise: r.depositMaxPaise ?? null,
          microMarketIds: r.microMarketIds,
          possession: r.possession ?? null,
          furnishing: r.furnishing,
          parkingRequired: r.parkingRequired ?? null,
          purpose: r.purpose ?? null,
          financing: r.financing ?? null,
          loanPreapproved: r.loanPreapproved ?? null,
          subSource: input.subSource ?? null,
          campaignId: input.campaignId ?? null,
          updatedAt: now,
          updatedBy: session.userId,
        })
        .where(eq(leads.id, cap.leadId));
    }

    let ownerUserId = cap.ownerUserId;
    if (input.ownerUserId && input.ownerUserId !== cap.ownerUserId && can(session, 'leads', 'assign')) {
      await tx
        .update(leads)
        .set({ ownerUserId: input.ownerUserId, assignedAt: now, updatedAt: now, updatedBy: session.userId })
        .where(eq(leads.id, cap.leadId));
      await tx.insert(assignmentLog).values({
        organisationId: session.orgId,
        leadId: cap.leadId,
        fromUserId: cap.ownerUserId,
        toUserId: input.ownerUserId,
        reason: 'manual',
        note: 'Chosen while adding the lead',
        createdBy: session.userId,
      });
      ownerUserId = input.ownerUserId;
    }

    await tx.insert(activities).values({
      organisationId: session.orgId,
      type: 'note',
      subjectType: 'lead',
      subjectId: cap.leadId,
      leadId: cap.leadId,
      contactId: cap.contactId,
      actorUserId: session.userId,
      title: cap.isNew ? `Added by ${session.fullName}` : `Re-engaged by ${session.fullName}`,
      body: input.note ?? null,
      meta: { via: 'crm_manual', source: input.source, subSource: input.subSource ?? null },
    });

    setAudit({ entityId: cap.leadId, summary: cap.isNew ? `Added lead ${cap.leadCode}` : `Re-engaged lead ${cap.leadCode}` });
    return { leadId: cap.leadId, leadCode: cap.leadCode, contactId: cap.contactId, isNew: cap.isNew, reEngaged: cap.reEngaged, ownerUserId };
  },
);

/** "Re-engage" from the duplicate card: the person came back, so bump the existing lead instead of adding another. */
export const reEngageLead = action(
  { module: 'leads', perm: 'create', input: reEngageInput, audit: { action: 'update', entityType: 'leads' } },
  async ({ tx, session, input, setAudit }) => {
    const now = new Date();
    const [l] = await tx
      .update(leads)
      .set({
        reEngagedCount: sql`${leads.reEngagedCount} + 1`,
        lastEnquiryAt: now,
        lastActivityAt: now,
        status: sql`case when ${leads.status} in ('dormant','lost','junk') then 'open'::lead_status else ${leads.status} end`,
        updatedAt: now,
        updatedBy: session.userId,
      })
      .where(and(eq(leads.id, input.leadId), isNull(leads.deletedAt)))
      .returning({ id: leads.id, code: leads.code, contactId: leads.contactId, ownerUserId: leads.ownerUserId, reEngagedCount: leads.reEngagedCount });
    if (!l) throw new ActionError('That lead no longer exists');
    await tx.insert(activities).values({
      organisationId: session.orgId,
      type: 'enquiry',
      subjectType: 'lead',
      subjectId: l.id,
      leadId: l.id,
      contactId: l.contactId,
      actorUserId: session.userId,
      title: `Re-engaged by ${session.fullName}`,
      body: input.note ?? null,
      meta: { reEngaged: true, via: 'crm_duplicate_card' },
    });
    setAudit({ entityId: l.id, summary: `Re-engaged ${l.code}`, changes: { reEngagedCount: { from: l.reEngagedCount - 1, to: l.reEngagedCount } } });
    after(() => publish(topics.orgLeads(session.orgId), 'lead.reengaged', { leadId: l.id, code: l.code, ownerUserId: l.ownerUserId }).catch(() => {}));
    return { leadId: l.id, leadCode: l.code, reEngagedCount: l.reEngagedCount };
  },
);

// ---------------------------------------------------------------------------------------------- bulk

export interface ReassignChange {
  leadId: string;
  ownerUserId: string | null;
}

async function editableIds(tx: Parameters<Parameters<typeof withOrg>[1]>[0], session: Awaited<ReturnType<typeof requireSession>>, ids: string[]) {
  const scope = scopeWhere(session, 'leads', 'edit', leads.ownerUserId);
  return tx
    .select({ id: leads.id, ownerUserId: leads.ownerUserId, contactId: leads.contactId })
    .from(leads)
    .where(and(inArray(leads.id, ids), isNull(leads.deletedAt), scope ?? sql`true`));
}

async function applyOwners(
  tx: Parameters<Parameters<typeof withOrg>[1]>[0],
  session: Awaited<ReturnType<typeof requireSession>>,
  changes: { leadId: string; from: string | null; to: string | null; contactId: string }[],
  reason: 'bulk' | 'manual',
  note: string,
) {
  const now = new Date();
  const byTarget = new Map<string | null, string[]>();
  for (const c of changes) byTarget.set(c.to, [...(byTarget.get(c.to) ?? []), c.leadId]);
  for (const [to, ids] of byTarget) {
    await tx.update(leads).set({ ownerUserId: to, assignedAt: to ? now : null, updatedAt: now, updatedBy: session.userId }).where(inArray(leads.id, ids));
  }
  if (!changes.length) return;
  await tx.insert(assignmentLog).values(
    changes.map((c) => ({ organisationId: session.orgId, leadId: c.leadId, fromUserId: c.from, toUserId: c.to, reason, note, createdBy: session.userId })),
  );
  await tx.insert(activities).values(
    changes.map((c) => ({
      organisationId: session.orgId,
      type: 'assignment' as const,
      subjectType: 'lead' as const,
      subjectId: c.leadId,
      leadId: c.leadId,
      contactId: c.contactId,
      actorUserId: session.userId,
      title: note,
      meta: { from: c.from, to: c.to, reason },
    })),
  );
}

/** Reassign many leads. Returns the previous owners so the client can offer Undo. */
export const bulkReassign = action(
  { module: 'leads', perm: 'assign', input: bulkReassignInput, audit: { action: 'assign', entityType: 'leads' } },
  async ({ tx, session, input, setAudit }): Promise<{ changed: number; undo: ReassignChange[] }> => {
    if (input.ownerUserId) {
      const [u] = await tx.select({ id: users.id, name: users.fullName, isActive: users.isActive }).from(users).where(and(eq(users.id, input.ownerUserId), isNull(users.deletedAt)));
      if (!u || !u.isActive) throw new ActionError('Choose an active user');
    }
    const rows = await editableIds(tx, session, input.leadIds);
    const changes = rows.filter((r) => r.ownerUserId !== input.ownerUserId).map((r) => ({ leadId: r.id, from: r.ownerUserId, to: input.ownerUserId, contactId: r.contactId }));
    await applyOwners(tx, session, changes, 'bulk', input.ownerUserId ? 'Reassigned in bulk' : 'Unassigned in bulk');
    setAudit({ entityId: null, summary: `Reassigned ${changes.length} leads`, meta: { leadIds: changes.map((c) => c.leadId), to: input.ownerUserId } });
    after(() => publish(topics.orgLeads(session.orgId), 'lead.assigned', { leadIds: changes.map((c) => c.leadId), ownerUserId: input.ownerUserId }).catch(() => {}));
    return { changed: changes.length, undo: changes.map((c) => ({ leadId: c.leadId, ownerUserId: c.from })) };
  },
);

export const undoReassign = action(
  { module: 'leads', perm: 'assign', input: undoReassignInput, audit: { action: 'assign', entityType: 'leads' } },
  async ({ tx, session, input, setAudit }): Promise<{ changed: number }> => {
    const rows = await editableIds(tx, session, input.changes.map((c) => c.leadId));
    const want = new Map(input.changes.map((c) => [c.leadId, c.ownerUserId]));
    const changes = rows
      .filter((r) => want.has(r.id) && want.get(r.id) !== r.ownerUserId)
      .map((r) => ({ leadId: r.id, from: r.ownerUserId, to: want.get(r.id) ?? null, contactId: r.contactId }));
    await applyOwners(tx, session, changes, 'manual', 'Bulk reassignment undone');
    setAudit({ entityId: null, summary: `Undid reassignment of ${changes.length} leads` });
    return { changed: changes.length };
  },
);

export const bulkTagLeads = action(
  { module: 'leads', perm: 'edit', input: bulkTagInput, audit: { action: 'update', entityType: 'leads' } },
  async ({ tx, session, input, setAudit }): Promise<{ tagged: number; tagId: string }> => {
    const rows = await editableIds(tx, session, input.leadIds);
    const name = input.tag.trim();
    const [existing] = await tx.select({ id: tags.id }).from(tags).where(and(sql`lower(${tags.name}) = ${name.toLowerCase()}`, isNull(tags.deletedAt))).limit(1);
    const tagId = existing?.id ?? (await tx.insert(tags).values({ organisationId: session.orgId, name, createdBy: session.userId }).returning({ id: tags.id }))[0]!.id;
    if (rows.length) {
      await tx
        .insert(taggings)
        .values(rows.map((r) => ({ organisationId: session.orgId, tagId, entityType: 'lead' as const, entityId: r.id, createdBy: session.userId })))
        .onConflictDoNothing();
    }
    setAudit({ entityId: null, summary: `Tagged ${rows.length} leads "${name}"`, meta: { tagId, leadIds: rows.map((r) => r.id) } });
    return { tagged: rows.length, tagId };
  },
);

/** Move many leads to one stage with C3's stage engine. Leads in another pipeline or missing required fields are skipped. */
export const bulkChangeStage = action(
  { module: 'leads', perm: 'edit', input: bulkStageInput, audit: { action: 'update', entityType: 'leads' } },
  async ({ tx, session, input, setAudit }): Promise<{ moved: number; skipped: { leadId: string; reason: string }[] }> => {
    const [stage] = await tx.select({ pipelineId: stages.pipelineId, name: stages.name }).from(stages).where(eq(stages.id, input.stageId));
    if (!stage) throw new ActionError('That stage no longer exists');
    const skipped: { leadId: string; reason: string }[] = [];
    const events: Parameters<typeof runStageHooks>[0][] = [];
    let moved = 0;
    for (const leadId of input.leadIds) {
      try {
        const res = await tx.transaction((sp) => moveLeadToStage(sp, session, { leadId, toStageId: input.stageId }));
        if (res.changed) {
          moved++;
          events.push({
            orgId: session.orgId, leadId, pipelineId: res.pipelineId, fromStageId: res.fromStageId, toStageId: res.toStageId,
            toStageKey: res.toStageKey, toCategory: res.toCategory, actorUserId: session.userId, at: Date.now(),
          });
        }
      } catch (err) {
        skipped.push({ leadId, reason: err instanceof Error ? err.message : 'Could not move' });
      }
    }
    setAudit({ entityId: null, summary: `Moved ${moved} leads to ${stage.name}`, meta: { stageId: input.stageId, skipped: skipped.length } });
    if (events.length) {
      after(async () => {
        await publish(topics.orgLeads(session.orgId), 'lead.moved', { leadIds: events.map((e) => e.leadId), toStageId: input.stageId }).catch(() => {});
        for (const e of events) await runStageHooks(e);
      });
    }
    return { moved, skipped };
  },
);

/** Called before a client-side export: checks the export permission and writes the audit row. */
export const logLeadExport = action(
  { module: 'leads', perm: 'export', input: exportLogInput, audit: { action: 'export', entityType: 'leads' } },
  async ({ input, setAudit }) => {
    setAudit({ entityId: null, summary: `Exported ${input.count} leads as ${input.format.toUpperCase()}`, meta: { filters: input.filters ?? {}, format: input.format } });
    return { ok: true as const };
  },
);

// ---------------------------------------------------------------------------------------------- merge

export const mergeContactsAction = action(
  { module: 'contacts', perm: 'edit', input: mergeInput, audit: { action: 'merge', entityType: 'contacts' } },
  async ({ tx, session, input, setAudit }): Promise<MergeResult> => {
    const scope = scopeWhere(session, 'contacts', 'edit', contacts.ownerUserId);
    const ok = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(inArray(contacts.id, [input.survivorId, input.mergedId]), isNull(contacts.deletedAt), scope ?? sql`true`));
    if (ok.length !== 2) throw new ActionError('You can only merge contacts you can edit');
    try {
      const res = await mergeContacts(tx, {
        orgId: session.orgId,
        actorUserId: session.userId,
        survivorId: input.survivorId,
        mergedId: input.mergedId,
        winners: input.winners,
        fields: MERGE_FIELDS,
      });
      setAudit({ entityId: input.survivorId, summary: 'Merged two contacts', meta: { mergedContactId: input.mergedId, moved: res.moved, skipped: res.skipped } });
      return res;
    } catch (err) {
      if (err instanceof ActionError) throw err;
      throw new ActionError(err instanceof Error && err.message.length < 120 ? err.message : 'Could not merge these contacts');
    }
  },
);

