// Deal reads. Agents see their own deals (agent_user_id), managers their team, directors all.
import 'server-only';
import { aliasedTable, and, asc, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { contacts, deals, floors, leads, listings, lostReasons, offers, stages, towers, units, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { can, scopeWhere } from '@/lib/rbac';
import { checklistProgress, type ChecklistItem, type DealStatus, type DealType } from './service';
import type { DealDetail, DealRow, OfferDTO } from './types';

export interface DealFilters {
  status?: DealStatus | 'all';
  type?: DealType;
  q?: string;
}

const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

export async function listDeals(session: Session, f: DealFilters = {}): Promise<DealRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const conds: (SQL | undefined)[] = [isNull(deals.deletedAt), scopeWhere(session, 'deals', 'view', deals.agentUserId)];
    if (f.status && f.status !== 'all') conds.push(eq(deals.status, f.status));
    if (f.type) conds.push(eq(deals.dealType, f.type));
    const q = f.q?.trim().slice(0, 60).replace(/[%_]/g, '');
    if (q) conds.push(or(sql`${deals.code} ilike ${`%${q}%`}`, sql`${deals.title} ilike ${`%${q}%`}`, sql`${contacts.fullName} ilike ${`%${q}%`}`));
    const rows = await tx
      .select({
        id: deals.id,
        code: deals.code,
        title: deals.title,
        dealType: deals.dealType,
        status: deals.status,
        stageName: stages.name,
        stageColor: stages.color,
        clientName: contacts.fullName,
        agentName: users.fullName,
        valuePaise: deals.valuePaise,
        expectedCloseDate: deals.expectedCloseDate,
        checklist: deals.checklist,
        updatedAt: deals.updatedAt,
        lastOfferPaise: sql<number | null>`(select o.amount_paise from offers o where o.deal_id = ${deals.id} and o.deleted_at is null order by o.created_at desc limit 1)`,
        openOffer: sql<boolean>`exists (select 1 from offers o where o.deal_id = ${deals.id} and o.status = 'made' and o.deleted_at is null)`,
      })
      .from(deals)
      .innerJoin(stages, eq(stages.id, deals.stageId))
      .innerJoin(contacts, eq(contacts.id, deals.primaryContactId))
      .leftJoin(users, eq(users.id, deals.agentUserId))
      .where(and(...conds))
      .orderBy(desc(deals.updatedAt))
      .limit(500);
    return rows.map(({ checklist, ...r }) => {
      const p = checklistProgress(checklist);
      return { ...r, lastOfferPaise: r.lastOfferPaise === null ? null : Number(r.lastOfferPaise), checklistDone: p.done, checklistTotal: p.total, updatedAt: r.updatedAt.toISOString() };
    });
  });
}

/** Finds a deal by id or code (D-2031) inside the session's scope. */
export async function resolveDeal(tx: Tx, session: Session, idOrCode: string) {
  const byId = /^[0-9a-f-]{36}$/i.test(idOrCode);
  if (!byId && !/^D-\d{1,9}$/.test(idOrCode)) return null;
  const [d] = await tx
    .select()
    .from(deals)
    .where(and(byId ? eq(deals.id, idOrCode) : eq(deals.code, idOrCode), isNull(deals.deletedAt), scopeWhere(session, 'deals', 'view', deals.agentUserId)))
    .limit(1);
  return d ?? null;
}

export async function getDealDetail(tx: Tx, session: Session, idOrCode: string): Promise<DealDetail | null> {
  const d = await resolveDeal(tx, session, idOrCode);
  if (!d) return null;
  const agent = aliasedTable(users, 'agent');
  const [extra] = await tx
    .select({
      clientName: contacts.fullName,
      agentName: agent.fullName,
      leadCode: leads.code,
      listingCode: listings.code,
      listingTitle: listings.title,
      unitNumber: units.unitNumber,
      unitProjectId: units.projectId,
      towerName: towers.name,
      floorNumber: floors.number,
      lostReasonName: lostReasons.name,
    })
    .from(deals)
    .innerJoin(contacts, eq(contacts.id, deals.primaryContactId))
    .leftJoin(agent, eq(agent.id, deals.agentUserId))
    .leftJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(listings, eq(listings.id, deals.listingId))
    .leftJoin(units, eq(units.id, deals.unitId))
    .leftJoin(towers, eq(towers.id, units.towerId))
    .leftJoin(floors, eq(floors.id, units.floorId))
    .leftJoin(lostReasons, eq(lostReasons.id, deals.lostReasonId))
    .where(eq(deals.id, d.id))
    .limit(1);
  const [stageRows, reasonRows, offerRows] = await Promise.all([
    tx.select({ id: stages.id, name: stages.name, category: stages.category }).from(stages).where(and(eq(stages.pipelineId, d.pipelineId), isNull(stages.deletedAt))).orderBy(asc(stages.position)),
    tx
      .select({ id: lostReasons.id, name: lostReasons.name })
      .from(lostReasons)
      .where(and(eq(lostReasons.isActive, true), isNull(lostReasons.deletedAt), sql`(cardinality(${lostReasons.dealTypes}) = 0 or ${d.dealType} = any(${lostReasons.dealTypes}))`))
      .orderBy(asc(lostReasons.position)),
    tx
      .select({
        id: offers.id,
        parentOfferId: offers.parentOfferId,
        madeBy: offers.madeBy,
        amountPaise: offers.amountPaise,
        terms: offers.terms,
        status: offers.status,
        createdAt: offers.createdAt,
        createdByName: users.fullName,
      })
      .from(offers)
      .leftJoin(users, eq(users.id, offers.createdBy))
      .where(and(eq(offers.dealId, d.id), isNull(offers.deletedAt)))
      .orderBy(asc(offers.createdAt)),
  ]);
  const canEdit = can(session, 'deals', 'edit');
  return {
    id: d.id,
    code: d.code,
    title: d.title,
    dealType: d.dealType,
    status: d.status,
    pipelineId: d.pipelineId,
    stageId: d.stageId,
    stages: stageRows,
    lostReasons: reasonRows,
    lostReasonName: extra?.lostReasonName ?? null,
    lead: d.leadId && extra?.leadCode ? { id: d.leadId, code: extra.leadCode } : null,
    client: { id: d.primaryContactId, name: extra?.clientName ?? 'Client' },
    agent: d.agentUserId ? { id: d.agentUserId, name: extra?.agentName ?? 'Agent' } : null,
    listing: d.listingId && extra?.listingCode ? { id: d.listingId, code: extra.listingCode, title: extra.listingTitle ?? '' } : null,
    unit: d.unitId && extra?.unitNumber ? { id: d.unitId, projectId: extra.unitProjectId!, label: `${extra.towerName ?? ''} ${extra.unitNumber}, floor ${extra.floorNumber ?? ''}`.trim() } : null,
    valuePaise: d.valuePaise,
    tokenPaise: d.tokenPaise,
    expectedCloseDate: d.expectedCloseDate,
    agreementDate: d.agreementDate,
    closedAt: iso(d.closedAt),
    notes: d.notes,
    checklist: d.checklist as ChecklistItem[],
    offers: offerRows.map((o): OfferDTO => ({ ...o, createdAt: o.createdAt.toISOString() })),
    canEdit,
    createdAt: d.createdAt.toISOString(),
  };
}

export async function fetchDealDetail(session: Session, idOrCode: string): Promise<DealDetail | null> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getDealDetail(tx, session, idOrCode));
}
