// M2 seed: 40 sample buyers and tenants with requirement cards, so the Matches tab works before M4 leads exist.
// Runs after the listings seed. Every person is obviously fake; phones +91 90000 0XXXX, emails @example.com.
// If M4's lead seed already created pipelines and sources, those are reused by key.
import { and, eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import type { Tx } from '@/db/client';
import { computeAll } from '@/modules/matching/queries';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { contacts, leads, leadSources, pipelines, stages } = schema;

const L = 100;
const LAKH = 1_00_000 * L;
const CR = 1_00_00_000 * L;

// Deterministic pseudo random (no Math.random, so seeds are reproducible).
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const FIRST = ['Aarav', 'Diya', 'Kabir', 'Isha', 'Vihaan', 'Anaya', 'Reyansh', 'Myra', 'Arjun', 'Sara'];
const LAST = ['Sampletenant', 'Testbuyer', 'Demoseeker', 'Fakehome', 'Mockrenter'];

type Kind = 'tenant' | 'buyer' | 'investor' | 'commercial';

async function ensurePipeline(db: SeedDb, orgId: string, dealType: 'rental' | 'resale', name: string) {
  const [existing] = await db
    .select({ id: pipelines.id })
    .from(pipelines)
    .where(and(eq(pipelines.organisationId, orgId), eq(pipelines.dealType, dealType)))
    .limit(1);
  let pipelineId = existing?.id;
  if (!pipelineId) {
    const [p] = await db.insert(pipelines).values({ organisationId: orgId, name, dealType, isDefault: true }).returning({ id: pipelines.id });
    pipelineId = p!.id;
    await db.insert(stages).values(
      [
        ['new', 'New', 'open', 10],
        ['contacted', 'Contacted', 'open', 20],
        ['qualified', 'Qualified', 'open', 35],
        ['site_visit', 'Site visit', 'open', 55],
        ['negotiation', 'Negotiation', 'open', 75],
        ['won', 'Closed won', 'won', 100],
        ['lost', 'Lost', 'lost', 0],
      ].map(([key, n, category, probability], i) => ({
        organisationId: orgId,
        pipelineId: pipelineId!,
        key: key as string,
        name: n as string,
        category: category as 'open' | 'won' | 'lost',
        position: i,
        probability: probability as number,
      })),
    );
  }
  const [first] = await db
    .select({ id: stages.id })
    .from(stages)
    .where(eq(stages.pipelineId, pipelineId))
    .orderBy(stages.position)
    .limit(1);
  return { pipelineId, stageId: first!.id };
}

async function ensureSource(db: SeedDb, orgId: string) {
  const [s] = await db
    .select({ id: leadSources.id })
    .from(leadSources)
    .where(and(eq(leadSources.organisationId, orgId), eq(leadSources.key, 'website')))
    .limit(1);
  if (s) return s.id;
  const [n] = await db
    .insert(leadSources)
    .values({ organisationId: orgId, key: 'website', name: 'Website', category: 'website', qualityWeight: 70 })
    .returning({ id: leadSources.id });
  return n!.id;
}

export async function seedRequirements(db: SeedDb, core: CoreSeedResult): Promise<{ requirements: number; matches: number }> {
  const { orgId } = core;
  const rand = rng(2007);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;
  const rental = await ensurePipeline(db, orgId, 'rental', 'Rental');
  const resale = await ensurePipeline(db, orgId, 'resale', 'Resale');
  const sourceId = await ensureSource(db, orgId);
  const m = core.marketIds;
  const resMarkets = ['lokhandwala', 'oshiwara', 'versova', 'four-bungalows', 'seven-bungalows', 'veera-desai-road', 'yari-road', 'jvlr']
    .map((s) => m[s])
    .filter((x): x is string => !!x);
  const agents = ['asha', 'ravi', 'neha'].map((k) => core.userIds[k]).filter((x): x is string => !!x);

  const [{ max } = { max: 0 }] = await db
    .select({ max: sql<number>`coalesce(max(substring(${leads.code} from '[0-9]+$')::int), 10000)` })
    .from(leads)
    .where(eq(leads.organisationId, orgId));
  let codeNo = Number(max);

  let n = 0;
  for (let i = 0; i < 40; i++) {
    const kind: Kind = i < 22 ? 'tenant' : i < 34 ? 'buyer' : i < 37 ? 'investor' : 'commercial';
    const first = FIRST[i % FIRST.length]!;
    const last = LAST[Math.floor(i / FIRST.length) % LAST.length]!;
    const fullName = `${first} ${last}`;
    const phoneN = 70001 + i; // +91 90000 70001.. reserved for this seed
    const [c] = await db
      .insert(contacts)
      .values({
        organisationId: orgId,
        firstName: first,
        lastName: last,
        fullName,
        primaryPhone: `+9190000${phoneN}`,
        phoneNormalized: `90000${phoneN}`,
        primaryEmail: `${first.toLowerCase()}.${last.toLowerCase()}${i}@example.com`,
        roles: [kind === 'tenant' ? 'tenant' : 'buyer'],
        ownerUserId: agents[i % agents.length] ?? null,
        notes: 'Sample contact for matching demo (fake).',
      })
      .returning({ id: contacts.id });

    const prefs = [pick(resMarkets), ...(rand() < 0.5 ? [pick(resMarkets)] : [])];
    const bhk = kind === 'commercial' ? null : pick([1, 2, 2, 2, 3, 3, 4]);
    const base = {
      organisationId: orgId,
      code: `L-${++codeNo}`,
      contactId: c!.id,
      sourceId,
      ownerUserId: agents[i % agents.length] ?? null,
      status: 'open' as const,
      temperature: pick(['hot', 'warm', 'warm', 'cold'] as const),
      microMarketIds: [...new Set(prefs)],
      localityNotes: 'Sample requirement (fake)',
    };

    if (kind === 'tenant') {
      const rent = (bhk === 1 ? 45_000 : bhk === 2 ? 75_000 + Math.round(rand() * 35_000) : bhk === 3 ? 1_20_000 + Math.round(rand() * 60_000) : 2_00_000) * L;
      await db.insert(leads).values({
        ...base,
        pipelineId: rental.pipelineId,
        stageId: rental.stageId,
        intent: 'rent',
        segment: 'residential',
        propertyTypes: ['apartment'],
        bhkMin: bhk,
        bhkMax: bhk,
        carpetMinSqft: bhk ? bhk * 320 : null,
        rentMaxPaise: Math.round(rent / (1000 * L)) * 1000 * L,
        depositMaxPaise: Math.round((rent * 5) / LAKH) * LAKH,
        moveInBy: `2027-0${1 + (i % 3)}-${String(1 + (i % 27)).padStart(2, '0')}`,
        furnishing: rand() < 0.6 ? ['semi_furnished', 'fully_furnished'] : [],
        parkingRequired: rand() < 0.5 ? 1 : null,
        petsRequired: rand() < 0.15,
        tenantProfile: pick(['family', 'family', 'working_professionals', 'company_lease'] as const),
      });
    } else if (kind === 'commercial') {
      await db.insert(leads).values({
        ...base,
        pipelineId: rental.pipelineId,
        stageId: rental.stageId,
        intent: 'lease',
        segment: 'commercial',
        propertyTypes: ['office'],
        carpetMinSqft: 500 + Math.round(rand() * 1000),
        rentMaxPaise: (1_50_000 + Math.round(rand() * 2_00_000)) * L,
        microMarketIds: [m['veera-desai-road'], m['andheri-west']].filter((x): x is string => !!x),
      });
    } else {
      const top = bhk === 1 ? 1.2 * CR : bhk === 2 ? (1.8 + rand()) * CR : bhk === 3 ? (3 + rand() * 1.5) * CR : 6 * CR;
      await db.insert(leads).values({
        ...base,
        pipelineId: resale.pipelineId,
        stageId: resale.stageId,
        intent: kind === 'investor' ? 'invest' : 'buy',
        segment: 'residential',
        propertyTypes: ['apartment'],
        bhkMin: bhk,
        bhkMax: bhk,
        carpetMinSqft: bhk ? bhk * 330 : null,
        budgetMinPaise: Math.round((top * 0.75) / LAKH) * LAKH,
        budgetMaxPaise: Math.round(top / LAKH) * LAKH,
        possession: pick(['immediate', 'within_6m', 'flexible'] as const),
        parkingRequired: rand() < 0.6 ? 1 : null,
        purpose: kind === 'investor' ? 'investment' : 'self_use',
        financing: pick(['home_loan', 'cash'] as const),
      });
    }
    n++;
  }

  const stats = await db.transaction((tx) => computeAll(tx as unknown as Tx, orgId));
  return { requirements: n, matches: stats.matched };
}
