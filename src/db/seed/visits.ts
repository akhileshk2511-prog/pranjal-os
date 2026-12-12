// M8 seed: site visits. Leads sitting in "Site visit scheduled" get an upcoming visit; leads past "Site visit done"
// get a completed visit with agent feedback. Each agent also gets three visits today so the day route has a shape.
// Everything is fake demo data; reminders are queued exactly as a real booking would queue them.
import { randomBytes } from 'node:crypto';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { reminderPlan } from '@/modules/visits/service';
import { istInstant, istParts } from '@/modules/visits/slots';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { leads, listings, matches, reminders, stages, visitFeedback, visitListings, visits } = schema;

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

const LIKED = ['Good light', 'Society upkeep', 'Close to the station', 'Open view', 'Quiet lane', 'Large living room'];
const DISLIKED = ['Small kitchen', 'Old lift', 'Parking is tight', 'West facing', 'Road noise', 'High maintenance'];
const NEXT = ['second_visit', 'negotiate', 'more_options', 'thinking'] as const;

export async function seedVisits(db: SeedDb, core: CoreSeedResult, now = new Date()) {
  const orgId = core.orgId;
  const rand = rng(8080);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)]!;
  const agents = ['asha', 'ravi', 'neha'].map((k) => core.userIds[k]).filter((x): x is string => !!x);

  const pool = await db
    .select({ id: listings.id, lat: listings.lat, lng: listings.lng })
    .from(listings)
    .where(and(eq(listings.organisationId, orgId), isNull(listings.deletedAt), isNotNull(listings.lat), inArray(listings.status, ['available', 'on_hold', 'under_offer'])));
  if (!pool.length) return { visits: 0, completed: 0, upcoming: 0, today: 0 };

  const rows = await db
    .select({ id: leads.id, contactId: leads.contactId, owner: leads.ownerUserId, key: stages.key, position: stages.position, category: stages.category })
    .from(leads)
    .innerJoin(stages, eq(stages.id, leads.stageId))
    .where(and(eq(leads.organisationId, orgId), isNull(leads.deletedAt), isNotNull(leads.ownerUserId)));
  const doneAt = new Map<string, number>();
  for (const s of await db.select({ pipelineId: stages.pipelineId, key: stages.key, position: stages.position }).from(stages).where(eq(stages.key, 'visit_done'))) doneAt.set(s.pipelineId, s.position);
  const leadPipe = new Map((await db.select({ id: leads.id, p: leads.pipelineId }).from(leads).where(eq(leads.organisationId, orgId))).map((r) => [r.id, r.p]));

  const scheduled = rows.filter((r) => r.key === 'visit_scheduled').slice(0, 24);
  const done = rows.filter((r) => r.category !== 'lost' && (doneAt.get(leadPipe.get(r.id)!) ?? 99) <= r.position).slice(0, 60);

  const topMatches = new Map<string, string[]>();
  const leadIds = [...scheduled, ...done].map((r) => r.id);
  if (leadIds.length) {
    const ms = await db.select({ leadId: matches.leadId, listingId: matches.listingId }).from(matches).where(and(inArray(matches.leadId, leadIds), isNotNull(matches.listingId))).orderBy(sql`score desc`);
    for (const m of ms) {
      const arr = topMatches.get(m.leadId) ?? [];
      if (arr.length < 3 && m.listingId && pool.some((p) => p.id === m.listingId)) arr.push(m.listingId);
      topMatches.set(m.leadId, arr);
    }
  }
  const listingsFor = (leadId: string, n: number) => {
    const fromMatches = topMatches.get(leadId) ?? [];
    const out = [...fromMatches];
    while (out.length < n) {
      const l = pick(pool).id;
      if (!out.includes(l)) out.push(l);
    }
    return out.slice(0, n);
  };

  const today = istParts(now);
  type Plan = { lead: (typeof rows)[number]; agent: string; start: Date; status: 'scheduled' | 'confirmed' | 'completed'; n: number };
  const plans: Plan[] = [];
  // Today: three per agent at 11:00, 13:30 and 16:30 IST, from the scheduled pool.
  let si = 0;
  for (const agent of agents) {
    for (const [h, m] of [[11, 0], [13, 30], [16, 30]] as const) {
      const lead = scheduled[si++];
      if (!lead) break;
      plans.push({ lead, agent, start: istInstant(today.y, today.m, today.day, h, m), status: h === 11 ? 'confirmed' : 'scheduled', n: 1 + Math.floor(rand() * 2) });
    }
  }
  for (; si < scheduled.length; si++) {
    const lead = scheduled[si]!;
    const day = 1 + Math.floor(rand() * 6);
    plans.push({ lead, agent: lead.owner ?? pick(agents), start: istInstant(today.y, today.m, today.day + day, pick([10, 11, 12, 14, 15, 17]), pick([0, 30])), status: rand() < 0.4 ? 'confirmed' : 'scheduled', n: 1 + Math.floor(rand() * 3) });
  }
  for (const lead of done) {
    const daysAgo = 2 + Math.floor(rand() * 40);
    plans.push({ lead, agent: lead.owner ?? pick(agents), start: istInstant(today.y, today.m, today.day - daysAgo, pick([10, 11, 12, 14, 15, 17]), pick([0, 30])), status: 'completed', n: 1 + Math.floor(rand() * 3) });
  }

  let seq = 0;
  const yymm = `${String(now.getUTCFullYear()).slice(2)}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const vRows = plans.map((p) => ({
    organisationId: orgId,
    code: `VIS-${yymm}-${String(++seq).padStart(4, '0')}`,
    status: p.status,
    leadId: p.lead.id,
    contactId: p.lead.contactId,
    agentUserId: p.agent,
    scheduledStart: p.start,
    scheduledEnd: new Date(p.start.getTime() + 60 * 60_000),
    bookedVia: pick(['crm', 'crm', 'crm', 'website', 'whatsapp'] as const),
    rescheduleToken: randomBytes(16).toString('base64url'),
    confirmedAt: p.status === 'confirmed' ? new Date(p.start.getTime() - 20 * 3_600_000) : null,
    checkInAt: p.status === 'completed' ? new Date(p.start.getTime() + 5 * 60_000) : null,
    checkInDistanceM: p.status === 'completed' ? Math.floor(rand() * 120) : null,
    checkOutAt: p.status === 'completed' ? new Date(p.start.getTime() + 55 * 60_000) : null,
    createdAt: new Date(p.start.getTime() - 3 * 86_400_000),
  }));
  const inserted = await db.insert(visits).values(vRows).returning({ id: visits.id });

  const vl: (typeof visitListings.$inferInsert)[] = [];
  const fb: (typeof visitFeedback.$inferInsert)[] = [];
  const rem: (typeof reminders.$inferInsert)[] = [];
  plans.forEach((p, i) => {
    const visitId = inserted[i]!.id;
    const ls = listingsFor(p.lead.id, p.n);
    ls.forEach((listingId, k) => vl.push({ organisationId: orgId, visitId, listingId, sequence: k + 1, status: p.status === 'completed' ? 'shown' : 'planned' }));
    if (p.status === 'completed') {
      const nextStep = pick(NEXT);
      for (const listingId of ls) {
        fb.push({
          organisationId: orgId, visitId, listingId, submittedBy: 'agent', interestLevel: 2 + Math.floor(rand() * 4), liked: pick(LIKED), disliked: pick(DISLIKED),
          budgetReaction: pick(['within', 'within', 'stretch', 'over'] as const), nextStep, closeProbability: 10 + Math.floor(rand() * 70), createdAt: p.start,
        });
      }
    } else {
      for (const r of reminderPlan(p.start, now, { clientReachable: true })) {
        rem.push({ organisationId: orgId, entityType: r.entityType, entityId: visitId, userId: r.to === 'agent' ? p.agent : null, contactId: r.to === 'client' ? p.lead.contactId : null, channel: r.channel, sendAt: r.sendAt });
      }
    }
  });
  if (vl.length) await db.insert(visitListings).values(vl);
  if (fb.length) await db.insert(visitFeedback).values(fb);
  if (rem.length) await db.insert(reminders).values(rem);
  return { visits: plans.length, completed: done.length, upcoming: scheduled.length, today: Math.min(scheduled.length, agents.length * 3) };
}
