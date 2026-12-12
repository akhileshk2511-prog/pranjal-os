// M10 lane C seed: towers, floors and 500 units for the two fictional demo projects from the PMS seed, a few live
// holds (one already past its expiry, to show the auto release), and about 30 deals with offers and checklists.
// Every name and RERA number here is a placeholder; nothing describes a real Pranjal project.
import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { defaultChecklist, formatDealCode, partiesFor, type ChecklistItem, type DealType } from '@/modules/deals/service';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { dealParticipants, deals, floors, leads, listings, lostReasons, offers, pipelines, projects, stages, towers, unitHolds, units } = schema;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FACINGS = ['north', 'east', 'south', 'west', 'north_east', 'south_west'] as const;
const LAKH = 100_000 * 100;

interface TowerPlan {
  name: string;
  floors: number;
  perFloor: number;
  /** Column layout: bhk and carpet per unit position on a floor. */
  layout: { bhk: number; type: string; carpet: number }[];
}

const PLANS: Record<string, TowerPlan[]> = {
  'sample-skyline-residences': [
    { name: 'Tower A', floors: 25, perFloor: 6, layout: [{ bhk: 2, type: '2BHK-A', carpet: 720 }, { bhk: 2, type: '2BHK-B', carpet: 760 }, { bhk: 3, type: '3BHK-A', carpet: 1050 }, { bhk: 3, type: '3BHK-B', carpet: 1120 }, { bhk: 2, type: '2BHK-C', carpet: 810 }, { bhk: 3, type: '3BHK-C', carpet: 1220 }] },
    { name: 'Tower B', floors: 25, perFloor: 6, layout: [{ bhk: 2, type: '2BHK-A', carpet: 720 }, { bhk: 2, type: '2BHK-B', carpet: 760 }, { bhk: 2, type: '2BHK-C', carpet: 810 }, { bhk: 3, type: '3BHK-A', carpet: 1050 }, { bhk: 3, type: '3BHK-B', carpet: 1120 }, { bhk: 3, type: '3BHK-C', carpet: 1220 }] },
  ],
  'demo-bayfront-towers': [
    { name: 'Wing 1', floors: 20, perFloor: 5, layout: [{ bhk: 3, type: '3BHK', carpet: 1150 }, { bhk: 3, type: '3BHK', carpet: 1180 }, { bhk: 4, type: '4BHK', carpet: 1650 }, { bhk: 3, type: '3BHK', carpet: 1150 }, { bhk: 2, type: '2BHK', carpet: 840 }] },
    { name: 'Wing 2', floors: 20, perFloor: 5, layout: [{ bhk: 2, type: '2BHK', carpet: 840 }, { bhk: 3, type: '3BHK', carpet: 1150 }, { bhk: 3, type: '3BHK', carpet: 1180 }, { bhk: 4, type: '4BHK', carpet: 1650 }, { bhk: 3, type: '3BHK', carpet: 1150 }] },
  ],
};

export async function seedProjects(db: SeedDb, core: CoreSeedResult, now = new Date()) {
  const orgId = core.orgId;
  const rand = rng(1010);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)]!;
  const director = core.userIds.meghna!;
  const agents = ['asha', 'ravi', 'neha'].map((k) => core.userIds[k]).filter((x): x is string => !!x);

  const projectRows = await db.select({ id: projects.id, slug: projects.slug, rera: projects.reraNumbers }).from(projects).where(and(eq(projects.organisationId, orgId), isNull(projects.deletedAt)));
  let unitCount = 0;
  const bookedUnits: { id: string; projectId: string }[] = [];
  const holdTargets: { id: string }[] = [];

  for (const p of projectRows) {
    const plan = PLANS[p.slug];
    if (!plan) continue;
    for (const [ti, tp] of plan.entries()) {
      const [tower] = await db
        .insert(towers)
        .values({
          organisationId: orgId,
          createdBy: director,
          projectId: p.id,
          name: tp.name,
          floorsCount: tp.floors,
          unitsPerFloor: tp.perFloor,
          reraNumber: `${p.rera[0] ?? 'P5180000DEMO'}-${ti + 1} (placeholder)`,
          possessionDate: ti === 0 ? '2028-12-31' : '2029-06-30',
          constructionStage: ti === 0 ? 'Placeholder: 14th slab' : 'Placeholder: plinth',
          position: ti,
        })
        .returning({ id: towers.id });
      const floorRows = await db
        .insert(floors)
        .values(Array.from({ length: tp.floors }, (_, i) => ({ organisationId: orgId, towerId: tower!.id, number: i + 1 })))
        .returning({ id: floors.id, number: floors.number });
      const values: (typeof units.$inferInsert)[] = [];
      for (const f of floorRows) {
        tp.layout.forEach((l, i) => {
          const top = f.number > tp.floors - 3; // top floors held back by the developer
          const r = rand();
          const lowBias = 1 - f.number / tp.floors; // lower floors sell first
          const status = top ? 'not_released' : r < 0.18 + lowBias * 0.35 ? (rand() < 0.4 ? 'sold' : 'booked') : r > 0.97 ? 'blocked' : 'available';
          values.push({
            organisationId: orgId,
            createdBy: director,
            projectId: p.id,
            towerId: tower!.id,
            floorId: f.id,
            unitNumber: String(f.number * 100 + i + 1),
            bhk: l.bhk,
            unitType: l.type,
            carpetSqft: l.carpet,
            builtUpSqft: Math.round(l.carpet * 1.2),
            facing: FACINGS[i % FACINGS.length],
            view: i % 3 === 0 ? 'Sea facing (placeholder)' : i % 3 === 1 ? 'Garden' : 'City',
            plcKeys: i % 3 === 0 ? ['sea_view'] : [],
            status,
          });
        });
      }
      const inserted = await db.insert(units).values(values).returning({ id: units.id, status: units.status, projectId: units.projectId });
      unitCount += inserted.length;
      bookedUnits.push(...inserted.filter((u) => u.status === 'booked'));
      holdTargets.push(...inserted.filter((u) => u.status === 'available').slice(10, 12));
    }
  }

  // Live holds: three running, one already expired (released on the next grid load or by the expiry job).
  const holdPlan = [
    { mins: 25, agent: agents[0] },
    { mins: 6 * 60, agent: agents[1] },
    { mins: 20 * 60, agent: agents[0] },
    { mins: -5, agent: agents[2] },
  ];
  for (const [i, h] of holdPlan.entries()) {
    const u = holdTargets[i];
    if (!u || !h.agent) continue;
    const expiresAt = new Date(now.getTime() + h.mins * 60_000);
    await db.update(units).set({ status: 'hold', holdByUserId: h.agent, holdExpiresAt: expiresAt }).where(eq(units.id, u.id));
    await db.insert(unitHolds).values({ organisationId: orgId, createdBy: h.agent, unitId: u.id, userId: h.agent, startedAt: new Date(now.getTime() - 30 * 60_000), expiresAt });
  }

  // ---------- deals ----------
  const pipeRows = await db.select({ id: pipelines.id, dealType: pipelines.dealType }).from(pipelines).where(eq(pipelines.organisationId, orgId));
  const stageRows = await db.select({ id: stages.id, pipelineId: stages.pipelineId, key: stages.key, category: stages.category }).from(stages).where(eq(stages.organisationId, orgId)).orderBy(asc(stages.position));
  const stageOf = (pipelineId: string, key: string) => stageRows.find((s) => s.pipelineId === pipelineId && s.key === key)!;
  const reasons = await db.select({ id: lostReasons.id }).from(lostReasons).where(eq(lostReasons.organisationId, orgId));

  const candidates = await db
    .select({ id: leads.id, contactId: leads.contactId, owner: leads.ownerUserId, pipelineId: leads.pipelineId, key: stages.key })
    .from(leads)
    .innerJoin(stages, eq(stages.id, leads.stageId))
    .where(and(eq(leads.organisationId, orgId), isNull(leads.deletedAt), isNotNull(leads.ownerUserId), inArray(stages.key, ['negotiation', 'token', 'agreement', 'won', 'visit_done'])))
    .orderBy(asc(leads.code))
    .limit(30);
  const listingPool = await db
    .select({ id: listings.id, code: listings.code, propertyId: listings.propertyId, type: listings.listingType, price: listings.pricePaise, rent: listings.rentPaiseMonthly })
    .from(listings)
    .where(and(eq(listings.organisationId, orgId), isNull(listings.deletedAt)));

  let n = 2000;
  let dealCount = 0;
  let offerCount = 0;
  for (const [i, l] of candidates.entries()) {
    const pipe = pipeRows.find((p) => p.id === l.pipelineId);
    if (!pipe) continue;
    const dealType = pipe.dealType as DealType;
    const won = l.key === 'won' || i % 9 === 4;
    const lost = !won && i % 11 === 7;
    const stageKey = won ? 'won' : lost ? 'lost' : l.key === 'visit_done' ? 'negotiation' : l.key;
    const stage = stageOf(pipe.id, stageKey) ?? stageOf(pipe.id, 'negotiation');
    const wantType = dealType === 'rental' ? 'rent' : dealType === 'commercial_lease' ? 'lease' : dealType === 'new_project' ? 'new_project' : 'resale';
    const listing = dealType === 'new_project' ? undefined : pick(listingPool.filter((x) => x.type === wantType).length ? listingPool.filter((x) => x.type === wantType) : listingPool);
    const unit = dealType === 'new_project' && won ? bookedUnits.shift() : undefined;
    const rent = dealType === 'rental' || dealType === 'commercial_lease';
    const ask = rent ? Number(listing?.rent ?? 85_000 * 100) : Number(listing?.price ?? (1.8 + rand() * 2) * 100 * LAKH);
    let checklist: ChecklistItem[] = defaultChecklist(dealType);
    const doneCount = won ? checklist.length : Math.floor(rand() * Math.min(4, checklist.length));
    checklist = checklist.map((c, k) => ({ ...c, done: k < doneCount }));
    const code = formatDealCode(++n);
    const created = new Date(now.getTime() - (5 + Math.floor(rand() * 40)) * 86_400_000);
    const [d] = await db
      .insert(deals)
      .values({
        organisationId: orgId,
        createdBy: l.owner,
        createdAt: created,
        code,
        title: `${code} ${dealType === 'new_project' ? 'unit booking' : listing ? listing.code : 'deal'} (demo)`,
        dealType,
        pipelineId: pipe.id,
        stageId: stage.id,
        status: won ? 'won' : lost ? 'lost' : 'open',
        leadId: l.id,
        primaryContactId: l.contactId,
        listingId: listing?.id ?? null,
        propertyId: listing?.propertyId ?? null,
        unitId: unit?.id ?? null,
        agentUserId: l.owner,
        valuePaise: won || stageKey === 'agreement' ? Math.round(ask * 0.96) : null,
        expectedCloseDate: new Date(now.getTime() + (7 + Math.floor(rand() * 45)) * 86_400_000).toISOString().slice(0, 10),
        tokenPaise: won ? Math.round(ask * (rent ? 1 : 0.02)) : null,
        tokenReceivedAt: won ? new Date(created.getTime() + 3 * 86_400_000) : null,
        closedAt: won || lost ? new Date(created.getTime() + 10 * 86_400_000) : null,
        lostReasonId: lost && reasons.length ? pick(reasons).id : null,
        checklist,
      })
      .returning({ id: deals.id });
    dealCount++;
    const [client] = partiesFor(dealType);
    await db.insert(dealParticipants).values([
      { organisationId: orgId, dealId: d!.id, role: client, contactId: l.contactId },
      { organisationId: orgId, dealId: d!.id, role: 'agent', userId: l.owner },
    ]);
    // Offer ladder: client opens low, owner counters, client comes up; the last is accepted on won deals.
    const [cSide, oSide] = partiesFor(dealType);
    const steps = 1 + Math.floor(rand() * 3);
    let parent: string | null = null;
    for (let s = 0; s < steps; s++) {
      const by = s % 2 === 0 ? cSide : oSide;
      const amount = Math.round(ask * (s % 2 === 0 ? 0.9 + s * 0.03 : 0.99 - s * 0.01));
      const last = s === steps - 1;
      const status = !last ? 'countered' : won ? 'accepted' : lost ? 'rejected' : 'made';
      const [o]: { id: string }[] = await db
        .insert(offers)
        .values({ organisationId: orgId, createdBy: l.owner, createdAt: new Date(created.getTime() + (s + 1) * 86_400_000), dealId: d!.id, parentOfferId: parent, madeBy: by, amountPaise: amount, status })
        .returning({ id: offers.id });
      parent = o!.id;
      offerCount++;
    }
  }
  return { units: unitCount, holds: holdPlan.length, deals: dealCount, offers: offerCount };
}
