// M4 seed: 600 leads across every source, with requirement cards, owners, stages and 90 days of timeline.
// Runs after the listings and requirements seeds. Everyone is obviously fake: phones +91 90000 3XXXX, emails @example.com.
// Pipelines: reuses any pipeline that already exists for a deal type (C3's pipelines seed or the M2 minimal ones)
// and only creates a minimal default for deal types that have none.
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { activities, contacts, leadEnquiries, leadSources, leads, listings, pipelines, stages, stageHistory, assignmentLog, roles, users, teamMembers } = schema;

type SourceCategory = (typeof leadSources.$inferInsert)['category'];
type DealType = (typeof pipelines.$inferInsert)['dealType'];

/** Source catalogue (key, name, category, quality weight, share of seeded leads). */
export const LEAD_SOURCE_CATALOGUE: { key: string; name: string; category: SourceCategory; quality: number; share: number }[] = [
  { key: '99acres', name: '99acres', category: 'portal', quality: 55, share: 9 },
  { key: 'magicbricks', name: 'MagicBricks', category: 'portal', quality: 55, share: 8 },
  { key: 'housing', name: 'Housing.com', category: 'portal', quality: 50, share: 7 },
  { key: 'nobroker', name: 'NoBroker', category: 'portal', quality: 45, share: 6 },
  { key: 'square_yards', name: 'Square Yards', category: 'portal', quality: 50, share: 5 },
  { key: 'meta_lead_ads', name: 'Meta lead ads', category: 'social_ads', quality: 40, share: 15 },
  { key: 'click_to_whatsapp', name: 'Click-to-WhatsApp ads', category: 'social_ads', quality: 60, share: 6 },
  { key: 'google_ads', name: 'Google ads', category: 'search_ads', quality: 65, share: 6 },
  { key: 'website', name: 'Website', category: 'website', quality: 70, share: 8 },
  { key: 'instagram', name: 'Instagram', category: 'messaging', quality: 45, share: 4 },
  { key: 'whatsapp', name: 'WhatsApp', category: 'messaging', quality: 65, share: 5 },
  { key: 'inbound_call', name: 'Inbound call', category: 'phone', quality: 75, share: 5 },
  { key: 'missed_call', name: 'Missed call', category: 'phone', quality: 50, share: 3 },
  { key: 'cold_list', name: 'Cold calling list', category: 'cold_list', quality: 20, share: 5 },
  { key: 'walk_in', name: 'Walk-in', category: 'walk_in', quality: 85, share: 4 },
  { key: 'referral', name: 'Referral', category: 'referral', quality: 90, share: 2 },
  { key: 'co_broker', name: 'Co-broker', category: 'co_broker', quality: 60, share: 1 },
  { key: 'channel_partner', name: 'Channel partner', category: 'channel_partner', quality: 60, share: 1 },
];

const DEFAULT_STAGES: [string, string, 'open' | 'won' | 'lost', number][] = [
  ['new', 'New', 'open', 10],
  ['contacted', 'Contacted', 'open', 20],
  ['qualified', 'Qualified', 'open', 35],
  ['site_visit', 'Site visit', 'open', 55],
  ['negotiation', 'Negotiation', 'open', 75],
  ['won', 'Closed won', 'won', 100],
  ['lost', 'Lost', 'lost', 0],
];
const PIPELINE_NAMES: Record<DealType, string> = {
  rental: 'Rental',
  resale: 'Resale',
  new_project: 'New project',
  commercial_lease: 'Commercial lease',
  commercial_sale: 'Commercial sale',
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const FIRST = [
  'Aditya', 'Priya', 'Rohan', 'Sneha', 'Karan', 'Pooja', 'Nikhil', 'Ananya', 'Rahul', 'Kavya', 'Siddharth', 'Tanvi', 'Varun', 'Riya',
  'Aman', 'Neha', 'Yash', 'Simran', 'Harsh', 'Ishita', 'Kunal', 'Meera', 'Dev', 'Aisha', 'Farhan', 'Zoya', 'Omkar', 'Gauri', 'Pranav', 'Sana',
];
const LAST = ['Demolead', 'Testcaller', 'Sampleseeker', 'Fakeprospect', 'Mockbuyer', 'Placeholder', 'Dummyenquiry', 'Examplelead'];

const NOTES = [
  'Wants to shift before school reopens.',
  'Prefers higher floor, sea-facing if possible.',
  'Company lease, needs GST invoice.',
  'Will visit with spouse on the weekend.',
  'Budget is firm, no stretch.',
  'Asked about society rules for pets.',
  'Comparing two options in Lokhandwala.',
  'Home loan pre-approval in progress.',
];

export interface LeadSeedResult {
  leads: number;
  activities: number;
  sources: number;
  orphans: number;
}

async function ensureSources(db: SeedDb, orgId: string): Promise<Record<string, string>> {
  const existing = await db.select({ id: leadSources.id, key: leadSources.key }).from(leadSources).where(eq(leadSources.organisationId, orgId));
  const have = new Map(existing.map((r) => [r.key, r.id]));
  const missing = LEAD_SOURCE_CATALOGUE.filter((s) => !have.has(s.key));
  if (missing.length) {
    const rows = await db
      .insert(leadSources)
      .values(missing.map((s) => ({ organisationId: orgId, key: s.key, name: s.name, category: s.category, qualityWeight: s.quality })))
      .returning({ id: leadSources.id, key: leadSources.key });
    for (const r of rows) have.set(r.key, r.id);
  }
  return Object.fromEntries(have);
}

interface PipeInfo {
  id: string;
  stages: { id: string; key: string; category: 'open' | 'won' | 'lost'; position: number }[];
}

async function ensurePipelines(db: SeedDb, orgId: string): Promise<Record<DealType, PipeInfo>> {
  const out = {} as Record<DealType, PipeInfo>;
  for (const dt of ['rental', 'resale', 'new_project', 'commercial_lease', 'commercial_sale'] as DealType[]) {
    // Commercial sales use the resale pipeline unless one was configured for them.
    if (dt === 'commercial_sale') {
      const [cs] = await db.select({ id: pipelines.id }).from(pipelines).where(and(eq(pipelines.organisationId, orgId), eq(pipelines.dealType, dt), isNull(pipelines.deletedAt))).limit(1);
      if (!cs) {
        out[dt] = out.resale;
        continue;
      }
    }
    const [p] = await db
      .select({ id: pipelines.id })
      .from(pipelines)
      .where(and(eq(pipelines.organisationId, orgId), eq(pipelines.dealType, dt), isNull(pipelines.deletedAt)))
      .orderBy(sql`${pipelines.isDefault} desc`, pipelines.position)
      .limit(1);
    let id = p?.id;
    if (!id) {
      const [np] = await db
        .insert(pipelines)
        .values({ organisationId: orgId, name: PIPELINE_NAMES[dt], dealType: dt, isDefault: true, position: Object.keys(out).length })
        .returning({ id: pipelines.id });
      id = np!.id;
      await db.insert(stages).values(
        DEFAULT_STAGES.map(([key, name, category, probability], i) => ({ organisationId: orgId, pipelineId: id!, key, name, category, position: i, probability })),
      );
    }
    const st = await db
      .select({ id: stages.id, key: stages.key, category: stages.category, position: stages.position })
      .from(stages)
      .where(and(eq(stages.pipelineId, id), eq(stages.isActive, true)))
      .orderBy(stages.position);
    out[dt] = { id, stages: st };
  }
  return out;
}

function pickWeighted<T extends { share: number }>(items: T[], r: number): T {
  const total = items.reduce((s, i) => s + i.share, 0);
  let x = r * total;
  for (const i of items) {
    x -= i.share;
    if (x <= 0) return i;
  }
  return items[items.length - 1]!;
}

async function chunkInsert<T>(rows: T[], size: number, fn: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

export async function seedLeads(db: SeedDb, core: CoreSeedResult, count = 600): Promise<LeadSeedResult> {
  const { orgId } = core;
  const rand = rng(4242);
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]!;

  const sourceIds = await ensureSources(db, orgId);
  const pipes = await ensurePipelines(db, orgId);

  const staff = await db
    .select({ id: users.id, role: roles.key })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(and(eq(users.organisationId, orgId), inArray(roles.key, ['agent', 'caller', 'sales_manager'])));
  const agents = staff.filter((s) => s.role === 'agent').map((s) => s.id);
  const callers = staff.filter((s) => s.role === 'caller').map((s) => s.id);
  const memberships = await db.select({ userId: teamMembers.userId, teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.organisationId, orgId));
  const teamOf = new Map(memberships.map((m) => [m.userId, m.teamId]));

  const pool = await db
    .select({
      id: listings.id, code: listings.code, listingType: listings.listingType, segment: listings.segment, propertyType: listings.propertyType,
      bhk: listings.bhk, pricePaise: listings.pricePaise, rentPaiseMonthly: listings.rentPaiseMonthly, depositPaise: listings.depositPaise,
      microMarketId: listings.microMarketId, projectId: listings.projectId, furnishing: listings.furnishing, carpet: listings.carpetSqft,
    })
    .from(listings)
    .where(and(eq(listings.organisationId, orgId), isNull(listings.deletedAt)));
  if (pool.length === 0) throw new Error('seedLeads needs the listings seed first');

  const [{ max }] = (await db
    .select({ max: sql<number>`coalesce(max(substring(${leads.code} from '[0-9]+$')::int), 10000)` })
    .from(leads)
    .where(eq(leads.organisationId, orgId))) as [{ max: number }];
  let codeNo = Number(max);

  const now = Date.now();
  const DAY = 86_400_000;
  const LAKH = 1_00_000 * 100;
  const THOUSAND = 1_000 * 100;
  const round = (n: number, s: number) => Math.round(n / s) * s;

  const contactRows: (typeof contacts.$inferInsert)[] = [];
  const leadRows: (typeof leads.$inferInsert & { _listing: (typeof pool)[number]; _dt: DealType; _stageIdx: number })[] = [];

  for (let i = 0; i < count; i++) {
    const src = pickWeighted(LEAD_SOURCE_CATALOGUE, rand());
    const l = pick(pool);
    const intent: (typeof leads.$inferInsert)['intent'] =
      l.listingType === 'rent' ? 'rent' : l.listingType === 'lease' ? 'lease' : l.listingType === 'pre_leased' ? 'invest' : 'buy';
    const dt: DealType =
      l.listingType === 'new_project' ? 'new_project' : l.segment === 'commercial' ? (intent === 'buy' ? 'commercial_sale' : 'commercial_lease') : intent === 'rent' || intent === 'lease' ? 'rental' : 'resale';
    const pipe = pipes[dt];
    // Stage distribution: most leads early in the funnel.
    const r = rand();
    const openStages = pipe.stages.filter((s) => s.category === 'open');
    const won = pipe.stages.find((s) => s.category === 'won');
    const lost = pipe.stages.find((s) => s.category === 'lost');
    let stage = openStages[0]!;
    if (r < 0.06 && won) stage = won;
    else if (r < 0.16 && lost) stage = lost;
    else {
      const w = [0.34, 0.24, 0.17, 0.14, 0.11];
      let x = rand();
      for (let k = 0; k < openStages.length; k++) {
        x -= w[k] ?? 0.05;
        if (x <= 0) {
          stage = openStages[k]!;
          break;
        }
      }
    }
    const createdAt = new Date(now - Math.floor(rand() * 90 * DAY) - Math.floor(rand() * DAY));
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const phoneKey = `90000${String(30000 + i).padStart(5, '0')}`;
    const contactId = crypto.randomUUID();
    const isRental = intent === 'rent' || intent === 'lease';
    contactRows.push({
      id: contactId,
      organisationId: orgId,
      fullName: name,
      firstName: name.split(' ')[0],
      lastName: name.split(' ')[1],
      primaryPhone: `+91${phoneKey}`,
      phoneNormalized: phoneKey,
      whatsappPhone: `+91${phoneKey}`,
      primaryEmail: rand() < 0.6 ? `${name.toLowerCase().replace(/\s+/g, '.')}.${i}@example.com` : null,
      roles: ['lead', isRental ? 'tenant' : 'buyer'],
      language: pick(['en', 'hi', 'mr', 'en']),
      isNri: rand() < 0.05,
      createdAt,
    });
    const orphan = rand() < 0.05;
    const ownerUserId = orphan ? null : pick(agents.length ? agents : callers);
    const presales = callers.length && rand() < 0.5 ? pick(callers) : null;
    const status: (typeof leads.$inferInsert)['status'] =
      stage.category === 'won' ? 'won' : stage.category === 'lost' ? 'lost' : stage.key === 'new' ? 'new' : 'open';
    const contacted = stage.key !== 'new';
    const ttfc = contacted ? Math.floor(60 + rand() * (rand() < 0.7 ? 1800 : 6 * 3600)) : null;
    const lastActivityAt = new Date(Math.min(now, createdAt.getTime() + Math.floor(rand() * 20 * DAY)));
    const nextFollow = status === 'new' || status === 'open' ? new Date(now + Math.floor((rand() - 0.3) * 6 * DAY)) : null;
    const reEngaged = rand() < 0.1 ? 1 + Math.floor(rand() * 3) : 0;
    const temp: (typeof leads.$inferInsert)['temperature'] = stage.position >= 3 ? 'hot' : rand() < 0.5 ? 'warm' : rand() < 0.6 ? 'cold' : 'hot';
    leadRows.push({
      _listing: l,
      _dt: dt,
      _stageIdx: stage.position,
      organisationId: orgId,
      code: `L-${++codeNo}`,
      contactId,
      pipelineId: pipe.id,
      stageId: stage.id,
      status,
      temperature: temp,
      score: Math.min(100, Math.round(src.quality * 0.5 + stage.position * 9 + (reEngaged ? 8 : 0) + rand() * 15)),
      ownerUserId,
      presalesUserId: presales,
      teamId: ownerUserId ? (teamOf.get(ownerUserId) ?? null) : null,
      branchId: core.branchId,
      sourceId: sourceIds[src.key]!,
      subSource: src.category === 'portal' ? pick(['Premium listing', 'Basic listing', 'Project page']) : null,
      intent,
      segment: l.segment,
      propertyTypes: [l.propertyType],
      bhkMin: l.bhk,
      bhkMax: l.bhk,
      carpetMinSqft: l.carpet ? round(l.carpet * 0.85, 10) : null,
      carpetMaxSqft: l.carpet ? round(l.carpet * 1.2, 10) : null,
      budgetMinPaise: !isRental && l.pricePaise ? round(l.pricePaise * 0.8, LAKH) : null,
      budgetMaxPaise: !isRental && l.pricePaise ? round(l.pricePaise * (1 + rand() * 0.2), LAKH) : null,
      rentMaxPaise: isRental && l.rentPaiseMonthly ? round(l.rentPaiseMonthly * (1 + rand() * 0.2), THOUSAND) : null,
      depositMaxPaise: isRental && l.depositPaise ? round(l.depositPaise * 1.1, THOUSAND) : null,
      microMarketIds: [l.microMarketId],
      projectIds: l.projectId ? [l.projectId] : [],
      possession: pick(['immediate', 'within_3m', 'within_6m', 'within_1y', 'flexible'] as const),
      furnishing: l.furnishing ? [l.furnishing] : [],
      parkingRequired: rand() < 0.6 ? 1 : null,
      purpose: isRental ? null : pick(['self_use', 'investment', 'both'] as const),
      financing: isRental ? null : pick(['home_loan', 'cash', 'mixed', 'undecided'] as const),
      loanPreapproved: isRental ? null : rand() < 0.3,
      tenantProfile: isRental ? pick(['family', 'company_lease', 'working_professionals'] as const) : null,
      isNri: false,
      reEngagedCount: reEngaged,
      lastEnquiryAt: reEngaged ? new Date(Math.min(now, createdAt.getTime() + 10 * DAY)) : createdAt,
      assignedAt: ownerUserId ? new Date(createdAt.getTime() + 30_000) : null,
      timeToAssignSeconds: ownerUserId ? Math.floor(5 + rand() * 60) : null,
      firstContactedAt: ttfc ? new Date(createdAt.getTime() + ttfc * 1000) : null,
      timeToFirstContactSeconds: ttfc,
      nextFollowUpAt: nextFollow,
      lastActivityAt,
      visitsCount: stage.position >= 3 ? 1 + Math.floor(rand() * 3) : 0,
      wonAt: status === 'won' ? lastActivityAt : null,
      lostAt: status === 'lost' ? lastActivityAt : null,
      createdAt,
      updatedAt: lastActivityAt,
      createdBy: null,
    });
  }

  await chunkInsert(contactRows, 300, (c) => db.insert(contacts).values(c));
  const inserted: { id: string; code: string }[] = [];
  await chunkInsert(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- strip seed-only helper fields before insert
    leadRows.map(({ _listing, _dt, _stageIdx, ...row }) => row),
    300,
    async (c) => inserted.push(...(await db.insert(leads).values(c).returning({ id: leads.id, code: leads.code }))),
  );
  const idByCode = new Map(inserted.map((r) => [r.code, r.id]));

  // ---- timeline, enquiries, stage history, assignment log
  const acts: (typeof activities.$inferInsert)[] = [];
  const enq: (typeof leadEnquiries.$inferInsert)[] = [];
  const hist: (typeof stageHistory.$inferInsert)[] = [];
  const assign: (typeof assignmentLog.$inferInsert)[] = [];
  for (const row of leadRows) {
    const leadId = idByCode.get(row.code)!;
    const base = { organisationId: orgId, subjectType: 'lead' as const, subjectId: leadId, leadId, contactId: row.contactId };
    const t0 = (row.createdAt as Date).getTime();
    const end = (row.lastActivityAt as Date).getTime();
    const at = (f: number) => new Date(t0 + Math.max(0, end - t0) * f);
    const srcKey = LEAD_SOURCE_CATALOGUE.find((s) => sourceIds[s.key] === row.sourceId)?.key ?? 'website';
    enq.push({ organisationId: orgId, leadId, contactId: row.contactId, sourceId: row.sourceId, listingId: row._listing.id, subSource: row.subSource ?? null, message: `Interested in ${row._listing.code}`, receivedAt: row.createdAt as Date, createdAt: row.createdAt as Date });
    acts.push({ ...base, type: 'enquiry', listingId: row._listing.id, title: `Enquiry from ${srcKey.replace(/_/g, ' ')} on ${row._listing.code}`, meta: { source: srcKey, listingCode: row._listing.code }, occurredAt: row.createdAt as Date, createdAt: row.createdAt as Date });
    if (row.ownerUserId) {
      assign.push({ organisationId: orgId, leadId, toUserId: row.ownerUserId, reason: 'rule', note: 'Seeded assignment', latencyMs: (row.timeToAssignSeconds ?? 10) * 1000, createdAt: row.assignedAt as Date });
      acts.push({ ...base, type: 'assignment', title: 'Assigned to owner', actorUserId: null, meta: { toUserId: row.ownerUserId }, occurredAt: row.assignedAt as Date, createdAt: row.assignedAt as Date });
    }
    const caller = row.presalesUserId ?? row.ownerUserId ?? null;
    const n = 1 + Math.floor(rand() * 6);
    for (let k = 0; k < n; k++) {
      const when = at((k + 1) / (n + 1));
      const kind = rand();
      if (kind < 0.4) {
        const connected = rand() < 0.65;
        const dur = connected ? 30 + Math.floor(rand() * 420) : 0;
        acts.push({ ...base, type: 'call', actorUserId: caller, title: connected ? `Outbound call, ${Math.round(dur / 60) || 1} min` : 'Outbound call, not answered', meta: { direction: 'outbound', durationSeconds: dur, disposition: connected ? pick(['interested', 'call_back', 'visit_planned']) : 'no_answer', fake: true }, occurredAt: when, createdAt: when });
      } else if (kind < 0.7) {
        const inbound = rand() < 0.5;
        acts.push({ ...base, type: 'whatsapp', actorUserId: inbound ? null : caller, title: inbound ? 'WhatsApp message received' : 'WhatsApp message sent', body: inbound ? 'Is this still available? Can I see it this weekend?' : `Sharing details of ${row._listing.code}. When would you like to visit?`, meta: { direction: inbound ? 'inbound' : 'outbound' }, occurredAt: when, createdAt: when });
      } else {
        acts.push({ ...base, type: 'note', actorUserId: caller, title: 'Note', body: pick(NOTES), occurredAt: when, createdAt: when });
      }
    }
    if (row._stageIdx > 0) {
      const pipe = pipes[row._dt];
      const path = pipe.stages.filter((s) => s.category === 'open' && s.position <= row._stageIdx);
      let prev = pipe.stages[0]!.id;
      let prevAt = t0;
      for (let k = 1; k < path.length; k++) {
        const when = at(k / (path.length + 1));
        hist.push({ organisationId: orgId, leadId, fromStageId: prev, toStageId: path[k]!.id, secondsInPrevious: Math.round((when.getTime() - prevAt) / 1000), createdAt: when });
        acts.push({ ...base, type: 'stage_change', actorUserId: row.ownerUserId ?? null, title: `Moved to ${path[k]!.key.replace(/_/g, ' ')}`, meta: { fromStageId: prev, toStageId: path[k]!.id }, occurredAt: when, createdAt: when });
        prev = path[k]!.id;
        prevAt = when.getTime();
      }
      if (row.stageId !== prev) {
        hist.push({ organisationId: orgId, leadId, fromStageId: prev, toStageId: row.stageId, createdAt: row.lastActivityAt as Date });
        acts.push({ ...base, type: 'stage_change', actorUserId: row.ownerUserId ?? null, title: row.status === 'won' ? 'Closed won' : row.status === 'lost' ? 'Marked lost' : 'Stage changed', meta: { toStageId: row.stageId }, occurredAt: row.lastActivityAt as Date, createdAt: row.lastActivityAt as Date });
      }
    }
    if ((row.visitsCount ?? 0) > 0) {
      const when = at(0.8);
      acts.push({ ...base, type: 'visit', actorUserId: row.ownerUserId ?? null, listingId: row._listing.id, title: `Site visit done at ${row._listing.code}`, meta: { listingCode: row._listing.code, fake: true }, occurredAt: when, createdAt: when });
    }
    if ((row.reEngagedCount ?? 0) > 0) {
      const when = row.lastEnquiryAt as Date;
      acts.push({ ...base, type: 'enquiry', title: `Enquired again (re-engaged)`, meta: { reEngaged: true, source: srcKey }, occurredAt: when, createdAt: when });
    }
  }

  await chunkInsert(enq, 500, (c) => db.insert(leadEnquiries).values(c));
  await chunkInsert(assign, 500, (c) => db.insert(assignmentLog).values(c));
  await chunkInsert(hist, 500, (c) => db.insert(stageHistory).values(c));
  await chunkInsert(acts, 500, (c) => db.insert(activities).values(c));

  return { leads: leadRows.length, activities: acts.length, sources: Object.keys(sourceIds).length, orphans: leadRows.filter((r) => !r.ownerUserId).length };
}
