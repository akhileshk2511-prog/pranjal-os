'use server';
// Deal actions: create from a lead, move stage, offers ladder (make, counter, accept, reject, withdraw),
// document checklist, close as won or lost. Every change lands on the lead timeline.
import { after } from 'next/server';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg, type Tx } from '@/db/client';
import { contacts, dealParticipants, deals, leads, listings, lostReasons, offers, pipelines, propertyOwners, stages, units } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import type { Session } from '@/lib/auth/types';
import { formatINR } from '@/lib/format';
import { can, scopeWhere } from '@/lib/rbac';
import { publishActivity, recordActivity } from '@/modules/timeline/write';
import type { TimelineItem } from '@/modules/timeline/types';
import { getDealDetail, resolveDeal } from './queries';
import {
  addItem, DEAL_TYPE_LABEL, defaultChecklist, formatDealCode, OFFER_BY_LABEL, partiesFor, planOfferMove, toggleItem,
  type ChecklistItem, type DealType, type OfferBy, type OfferLike,
} from './service';
import type { DealDetail } from './types';

const uuid = z.string().uuid();
const money = z.number().int().positive().max(10_000_000_000_00); // up to ₹1,000 crore in paise
const dealTypes = ['rental', 'resale', 'new_project', 'commercial_lease', 'commercial_sale'] as const;

export async function fetchDeal(idOrCode: string): Promise<DealDetail | null> {
  const session = await requireSession();
  if (!can(session, 'deals', 'view') || typeof idOrCode !== 'string' || idOrCode.length > 64) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getDealDetail(tx, session, idOrCode));
}

async function nextDealCode(tx: Tx): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(app_org_id()::text || ':deal_code'))`);
  const [row] = await tx.select({ n: sql<number | null>`max((substring(${deals.code} from '^D-([0-9]+)$'))::int)` }).from(deals);
  return formatDealCode(Math.max(2000, Number(row?.n ?? 0)) + 1);
}

async function lockDeal(tx: Tx, session: Session, id: string, scope: string) {
  const d = await resolveDeal(tx, session, id);
  if (!d) throw new ActionError('Deal not found');
  if (scope === 'own' && d.agentUserId !== session.userId) throw new ActionError('This deal belongs to another agent');
  await tx.select({ id: deals.id }).from(deals).where(eq(deals.id, d.id)).for('update');
  return d;
}

async function logOnLead(tx: Tx, session: Session, d: { id: string; leadId: string | null; primaryContactId: string }, title: string, body?: string, type: 'offer' | 'stage_change' | 'document' | 'system' = 'system'): Promise<TimelineItem> {
  return recordActivity(tx, {
    orgId: session.orgId,
    type,
    subjectType: d.leadId ? 'lead' : 'deal',
    subjectId: d.leadId ?? d.id,
    leadId: d.leadId,
    contactId: d.primaryContactId,
    actorUserId: session.userId,
    title,
    body: body ?? null,
    refTable: 'deals',
    refId: d.id,
  });
}

// ---------- create ----------

const createInput = z.object({
  leadId: uuid,
  dealType: z.enum(dealTypes).optional(),
  title: z.string().trim().max(140).optional(),
  listingCode: z.string().trim().max(20).optional(),
  unitId: uuid.optional(),
  valuePaise: money.optional(),
  expectedCloseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const createDeal = action(
  { module: 'deals', perm: 'create', input: createInput, audit: { action: 'create', entityType: 'deals' } },
  async ({ tx, session, input, setAudit }): Promise<{ id: string; code: string }> => {
    const [lead] = await tx
      .select({ id: leads.id, code: leads.code, contactId: leads.contactId, ownerUserId: leads.ownerUserId, dealType: pipelines.dealType, contactName: contacts.fullName })
      .from(leads)
      .innerJoin(pipelines, eq(pipelines.id, leads.pipelineId))
      .innerJoin(contacts, eq(contacts.id, leads.contactId))
      .where(and(eq(leads.id, input.leadId), isNull(leads.deletedAt), scopeWhere(session, 'leads', 'view', leads.ownerUserId)))
      .limit(1);
    if (!lead) throw new ActionError('Lead not found', { leadId: ['Pick one of your leads'] });
    const dealType: DealType = input.dealType ?? (lead.dealType as DealType);
    const pipeType = dealType === 'commercial_sale' ? 'resale' : dealType;
    const [pipe] = await tx.select({ id: pipelines.id }).from(pipelines).where(and(eq(pipelines.dealType, pipeType), isNull(pipelines.deletedAt))).orderBy(desc(pipelines.isDefault), asc(pipelines.position)).limit(1);
    if (!pipe) throw new ActionError(`No ${DEAL_TYPE_LABEL[dealType]} pipeline yet. Add one in Settings, Pipelines.`);
    const stageRows = await tx.select({ id: stages.id, key: stages.key, category: stages.category }).from(stages).where(and(eq(stages.pipelineId, pipe.id), isNull(stages.deletedAt))).orderBy(asc(stages.position));
    const stage = stageRows.find((s) => s.key === 'negotiation') ?? stageRows.find((s) => s.category === 'open');
    if (!stage) throw new ActionError('That pipeline has no open stage');

    let listing: { id: string; propertyId: string; title: string } | undefined;
    if (input.listingCode) {
      [listing] = await tx.select({ id: listings.id, propertyId: listings.propertyId, title: listings.title }).from(listings).where(and(eq(listings.code, input.listingCode.toUpperCase()), isNull(listings.deletedAt))).limit(1);
      if (!listing) throw new ActionError('No listing with that code', { listingCode: ['No listing with that code'] });
    }
    let unitLabel: string | undefined;
    if (input.unitId) {
      const [u] = await tx.select({ id: units.id, n: units.unitNumber }).from(units).where(and(eq(units.id, input.unitId), isNull(units.deletedAt))).limit(1);
      if (!u) throw new ActionError('Unit not found');
      unitLabel = `unit ${u.n}`;
    }
    let ownerContactId: string | null = null;
    if (listing) {
      const [o] = await tx.select({ id: propertyOwners.contactId }).from(propertyOwners).where(and(eq(propertyOwners.propertyId, listing.propertyId), isNull(propertyOwners.deletedAt))).orderBy(desc(propertyOwners.isPrimary)).limit(1);
      ownerContactId = o?.id ?? null;
    }
    const code = await nextDealCode(tx);
    const title = input.title || `${lead.contactName}, ${DEAL_TYPE_LABEL[dealType].toLowerCase()}${listing ? `, ${input.listingCode!.toUpperCase()}` : unitLabel ? `, ${unitLabel}` : ''}`;
    const [d] = await tx
      .insert(deals)
      .values({
        organisationId: session.orgId,
        createdBy: session.userId,
        code,
        title,
        dealType,
        pipelineId: pipe.id,
        stageId: stage.id,
        leadId: lead.id,
        primaryContactId: lead.contactId,
        listingId: listing?.id ?? null,
        propertyId: listing?.propertyId ?? null,
        unitId: input.unitId ?? null,
        ownerContactId,
        agentUserId: lead.ownerUserId ?? session.userId,
        valuePaise: input.valuePaise ?? null,
        expectedCloseDate: input.expectedCloseDate ?? null,
        checklist: defaultChecklist(dealType),
      })
      .returning({ id: deals.id, code: deals.code, leadId: deals.leadId, primaryContactId: deals.primaryContactId });
    const [client, owner] = partiesFor(dealType);
    await tx.insert(dealParticipants).values([
      { organisationId: session.orgId, createdBy: session.userId, dealId: d!.id, role: client, contactId: lead.contactId },
      ...(ownerContactId ? [{ organisationId: session.orgId, createdBy: session.userId, dealId: d!.id, role: owner, contactId: ownerContactId }] : []),
      { organisationId: session.orgId, createdBy: session.userId, dealId: d!.id, role: 'agent' as const, userId: lead.ownerUserId ?? session.userId },
    ]);
    const item = await logOnLead(tx, session, d!, `Deal ${code} opened`, title);
    setAudit({ entityId: d!.id, summary: `Opened deal ${code}` });
    after(() => publishActivity(session.orgId, item));
    return { id: d!.id, code };
  },
);

// ---------- stage and close ----------

export const moveDealStage = action(
  {
    module: 'deals',
    perm: 'edit',
    input: z.object({ dealId: uuid, stageId: uuid, lostReasonId: uuid.optional(), note: z.string().trim().max(500).optional() }),
    audit: { action: 'update', entityType: 'deals' },
  },
  async ({ tx, session, input, scope, setAudit }) => {
    const d = await lockDeal(tx, session, input.dealId, scope);
    const [s] = await tx.select().from(stages).where(and(eq(stages.id, input.stageId), eq(stages.pipelineId, d.pipelineId), isNull(stages.deletedAt))).limit(1);
    if (!s) throw new ActionError('Pick a stage from this pipeline');
    if (s.id === d.stageId) return { status: d.status };
    if (s.category === 'won' && !d.valuePaise) throw new ActionError('Add the deal value before closing as won');
    if (s.category === 'lost') {
      if (!input.lostReasonId) throw new ActionError('Pick why it was lost', { lostReasonId: ['Pick a reason'] });
      const [r] = await tx.select({ id: lostReasons.id }).from(lostReasons).where(eq(lostReasons.id, input.lostReasonId)).limit(1);
      if (!r) throw new ActionError('Pick a reason');
    }
    const status = s.category === 'won' ? 'won' : s.category === 'lost' ? 'lost' : 'open';
    await tx
      .update(deals)
      .set({
        stageId: s.id,
        status,
        closedAt: status === 'open' ? null : sql`now()`,
        lostReasonId: status === 'lost' ? input.lostReasonId! : null,
        updatedBy: session.userId,
      })
      .where(eq(deals.id, d.id));
    if (status === 'open' && d.status !== 'open') {
      // Reopened: any offer that expired with the close stays closed; nothing else to undo.
    }
    if (status !== 'open') await tx.update(offers).set({ status: 'expired' }).where(and(eq(offers.dealId, d.id), eq(offers.status, 'made')));
    const title = status === 'won' ? `Deal ${d.code} won` : status === 'lost' ? `Deal ${d.code} lost` : `Deal ${d.code} moved to ${s.name}`;
    const item = await logOnLead(tx, session, d, title, input.note, 'stage_change');
    setAudit({ entityId: d.id, summary: title, changes: { stageId: { from: d.stageId, to: s.id } } });
    after(() => publishActivity(session.orgId, item));
    return { status };
  },
);

export const updateDealFields = action(
  {
    module: 'deals',
    perm: 'edit',
    input: z.object({
      dealId: uuid,
      title: z.string().trim().min(2).max(140).optional(),
      valuePaise: money.nullable().optional(),
      tokenPaise: money.nullable().optional(),
      expectedCloseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      agreementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      notes: z.string().trim().max(4000).nullable().optional(),
    }),
    audit: { action: 'update', entityType: 'deals' },
  },
  async ({ tx, session, input, scope, setAudit }) => {
    const d = await lockDeal(tx, session, input.dealId, scope);
    const set: Partial<typeof deals.$inferInsert> = {
      title: input.title,
      valuePaise: input.valuePaise,
      tokenPaise: input.tokenPaise,
      expectedCloseDate: input.expectedCloseDate,
      agreementDate: input.agreementDate,
      notes: input.notes,
      updatedBy: session.userId,
    };
    const patch = input;
    if (patch.tokenPaise && !d.tokenReceivedAt) set.tokenReceivedAt = new Date();
    await tx.update(deals).set(set).where(eq(deals.id, d.id));
    setAudit({ entityId: d.id, summary: `Updated deal ${d.code}` });
    return { ok: true };
  },
);

// ---------- offers ----------

const offerMove = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('make'), by: z.enum(['buyer', 'seller', 'tenant', 'landlord']), amountPaise: money, terms: z.string().trim().max(500).optional() }),
  z.object({ kind: z.literal('counter'), offerId: uuid, amountPaise: money, terms: z.string().trim().max(500).optional() }),
  z.object({ kind: z.literal('accept'), offerId: uuid }),
  z.object({ kind: z.literal('reject'), offerId: uuid }),
  z.object({ kind: z.literal('withdraw'), offerId: uuid }),
]);

export const offerAction = action(
  { module: 'deals', perm: 'edit', input: z.object({ dealId: uuid, move: offerMove }), audit: { action: 'update', entityType: 'offers' } },
  async ({ tx, session, input, scope, setAudit }) => {
    const d = await lockDeal(tx, session, input.dealId, scope);
    const ladder = (await tx
      .select({ id: offers.id, parentOfferId: offers.parentOfferId, madeBy: offers.madeBy, amountPaise: offers.amountPaise, status: offers.status, createdAt: offers.createdAt })
      .from(offers)
      .where(and(eq(offers.dealId, d.id), isNull(offers.deletedAt)))) as OfferLike[];
    const plan = planOfferMove(d.dealType, ladder, input.move, d.status);
    if (!plan.ok) throw new ActionError(plan.error);
    for (const u of plan.updates) await tx.update(offers).set({ status: u.status, updatedBy: session.userId }).where(eq(offers.id, u.id));
    let newId: string | null = null;
    if (plan.insert) {
      const terms = 'terms' in input.move ? (input.move.terms ?? null) : null;
      const [o] = await tx
        .insert(offers)
        .values({ organisationId: session.orgId, createdBy: session.userId, dealId: d.id, parentOfferId: plan.insert.parentOfferId, madeBy: plan.insert.madeBy, amountPaise: plan.insert.amountPaise, terms })
        .returning({ id: offers.id });
      newId = o!.id;
    }
    if (plan.acceptedAmountPaise) await tx.update(deals).set({ valuePaise: plan.acceptedAmountPaise, updatedBy: session.userId }).where(eq(deals.id, d.id));
    else await tx.update(deals).set({ updatedBy: session.userId }).where(eq(deals.id, d.id));
    const target = 'offerId' in input.move ? ladder.find((o) => o.id === (input.move as { offerId: string }).offerId) : undefined;
    const who = (by: OfferBy) => OFFER_BY_LABEL[by].toLowerCase();
    const title =
      input.move.kind === 'make'
        ? `Offer of ${formatINR(input.move.amountPaise)} from the ${who(input.move.by)}`
        : input.move.kind === 'counter'
          ? `Counter of ${formatINR(input.move.amountPaise)} from the ${who(plan.insert!.madeBy)}`
          : `${OFFER_BY_LABEL[target!.madeBy]} offer of ${formatINR(target!.amountPaise)} ${input.move.kind === 'accept' ? 'accepted' : input.move.kind === 'reject' ? 'rejected' : 'withdrawn'}`;
    const item = await logOnLead(tx, session, d, title, undefined, 'offer');
    setAudit({ entityId: newId ?? target?.id ?? d.id, summary: `${d.code}: ${title}` });
    after(() => publishActivity(session.orgId, item));
    return { id: newId };
  },
);

// ---------- checklist ----------

export const updateChecklist = action(
  {
    module: 'deals',
    perm: 'edit',
    input: z.object({
      dealId: uuid,
      op: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('toggle'), key: z.string().max(80), done: z.boolean() }),
        z.object({ kind: z.literal('add'), label: z.string().trim().min(2).max(120) }),
      ]),
    }),
    audit: { action: 'update', entityType: 'deals' },
  },
  async ({ tx, session, input, scope, setAudit }): Promise<ChecklistItem[]> => {
    const d = await lockDeal(tx, session, input.dealId, scope);
    let next: ChecklistItem[];
    try {
      next = input.op.kind === 'toggle' ? toggleItem(d.checklist, input.op.key, input.op.done) : addItem(d.checklist, input.op.label);
    } catch (e) {
      throw new ActionError((e as Error).message);
    }
    await tx.update(deals).set({ checklist: next, updatedBy: session.userId }).where(eq(deals.id, d.id));
    const label = input.op.kind === 'toggle' ? d.checklist.find((i) => i.key === (input.op as { key: string }).key)?.label : input.op.label;
    const summary = input.op.kind === 'toggle' ? `${label}: ${input.op.done ? 'done' : 'not done'}` : `Added document: ${label}`;
    if (input.op.kind === 'toggle' && input.op.done) {
      const item = await logOnLead(tx, session, d, `${label} done`, `Deal ${d.code}`, 'document');
      after(() => publishActivity(session.orgId, item));
    }
    setAudit({ entityId: d.id, summary: `${d.code}: ${summary}` });
    return next;
  },
);
