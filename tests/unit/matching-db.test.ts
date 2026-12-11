// Matching against Postgres as app_user (RLS on): SQL prefilter + scoring + storage, and timing.
// Creates its own throwaway organisation, so it does not depend on (or disturb) the demo seed.
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import type { Tx } from '@/db/client';
import { computeForListing, computeForRequirement, matchesForListing, matchesForRequirement } from '@/modules/matching/queries';

const ownerUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;
const run = ownerUrl && appUrl ? describe : describe.skip;

const L = 100;

run('matching in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const ownerDb = drizzle(owner, { schema, casing: 'snake_case' });
  const app = postgres(appUrl!, { max: 2, onnotice: () => {} });
  const appDb = drizzle(app, { schema, casing: 'snake_case' });
  const tag = `match-test-${Date.now()}`;
  let orgId = '';
  const ids = { lok: '', osh: '', kan: '', listingNear: '', listingFar: '', leadTenant: '', leadBuyer: '' };

  async function asOrg<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
      return fn(tx as unknown as Tx);
    });
  }

  beforeAll(async () => {
    const s = schema;
    const [org] = await ownerDb.insert(s.organisations).values({ name: 'Match Test Org', slug: tag }).returning();
    orgId = org!.id;
    const mm = await ownerDb
      .insert(s.microMarkets)
      .values([
        { organisationId: orgId, name: 'Lokhandwala', slug: 'lokhandwala', lat: 19.143, lng: 72.825 },
        { organisationId: orgId, name: 'Oshiwara', slug: 'oshiwara', lat: 19.149, lng: 72.835 },
        { organisationId: orgId, name: 'Kandivali West', slug: 'kandivali-west', lat: 19.204, lng: 72.841 },
      ])
      .returning();
    ids.lok = mm[0]!.id;
    ids.osh = mm[1]!.id;
    ids.kan = mm[2]!.id;
    const props = await ownerDb
      .insert(s.properties)
      .values([
        { organisationId: orgId, microMarketId: ids.osh, propertyType: 'apartment', bhk: 2 },
        { organisationId: orgId, microMarketId: ids.kan, propertyType: 'apartment', bhk: 2 },
      ])
      .returning();
    const ls = await ownerDb
      .insert(s.listings)
      .values([
        {
          organisationId: orgId, code: 'T-R-1', slug: 't-r-1', propertyId: props[0]!.id, listingType: 'rent', status: 'available',
          title: '2 BHK in Oshiwara', microMarketId: ids.osh, propertyType: 'apartment', segment: 'residential', bhk: 2,
          carpetSqft: 720, rentPaiseMonthly: 88_000 * L, depositPaise: 4_00_000 * L, furnishing: 'semi_furnished', parkingCount: 1,
        },
        {
          organisationId: orgId, code: 'T-R-2', slug: 't-r-2', propertyId: props[1]!.id, listingType: 'rent', status: 'available',
          title: '2 BHK in Kandivali', microMarketId: ids.kan, propertyType: 'apartment', segment: 'residential', bhk: 2,
          carpetSqft: 720, rentPaiseMonthly: 60_000 * L, furnishing: 'semi_furnished', parkingCount: 1,
        },
      ])
      .returning();
    ids.listingNear = ls[0]!.id;
    ids.listingFar = ls[1]!.id;
    const [src] = await ownerDb.insert(s.leadSources).values({ organisationId: orgId, key: 'website', name: 'Website', category: 'website' }).returning();
    const [pl] = await ownerDb.insert(s.pipelines).values({ organisationId: orgId, name: 'Rental', dealType: 'rental' }).returning();
    const [st] = await ownerDb.insert(s.stages).values({ organisationId: orgId, pipelineId: pl!.id, key: 'new', name: 'New', position: 0 }).returning();
    const cs = await ownerDb
      .insert(s.contacts)
      .values([
        { organisationId: orgId, fullName: 'Test Tenant Demo' },
        { organisationId: orgId, fullName: 'Test Buyer Demo' },
      ])
      .returning();
    const base = { organisationId: orgId, sourceId: src!.id, pipelineId: pl!.id, stageId: st!.id, status: 'open' as const };
    const leadsRows = await ownerDb
      .insert(s.leads)
      .values([
        {
          ...base, code: 'TL-1', contactId: cs[0]!.id, intent: 'rent', segment: 'residential', bhkMin: 2, bhkMax: 2,
          rentMaxPaise: 85_000 * L, microMarketIds: [ids.lok], parkingRequired: 1,
        },
        { ...base, code: 'TL-2', contactId: cs[1]!.id, intent: 'buy', segment: 'residential', budgetMaxPaise: 2_00_00_000 * L },
      ])
      .returning();
    ids.leadTenant = leadsRows[0]!.id;
    ids.leadBuyer = leadsRows[1]!.id;
  });

  afterAll(async () => {
    await owner`delete from organisations where id = ${orgId}`;
    await owner.end();
    await app.end();
  });

  it('stores matches for a listing with reasons', async () => {
    const stats = await asOrg((tx) => computeForListing(tx, orgId, ids.listingNear));
    expect(stats.matched).toBe(1); // tenant yes, buyer no (rent listing)
    const rows = await asOrg((tx) => matchesForListing(tx, ids.listingNear));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.leadCode).toBe('TL-1');
    const labels = rows[0]!.reasons.map((r) => r.label);
    expect(labels).toContain('₹3K/month over budget');
    expect(labels).toContain('Next to Lokhandwala');
    expect(['strong', 'good']).toContain(rows[0]!.band);
  });

  it('drops far away listings and computes from the requirement side', async () => {
    await asOrg((tx) => computeForRequirement(tx, orgId, ids.leadTenant));
    const rows = await asOrg((tx) => matchesForRequirement(tx, ids.leadTenant));
    expect(rows.map((r) => r.listingCode)).toEqual(['T-R-1']);
  });

  it('removes stale matches when the listing changes', async () => {
    await owner`update listings set status = 'rented' where id = ${ids.listingNear}`;
    await asOrg((tx) => computeForListing(tx, orgId, ids.listingNear));
    const rows = await asOrg((tx) => matchesForListing(tx, ids.listingNear));
    expect(rows).toHaveLength(0);
    await owner`update listings set status = 'available' where id = ${ids.listingNear}`;
  });

  it('is fast: one listing against 600 requirements under 200 ms', async () => {
    const [src] = await owner`select id, (select id from pipelines where organisation_id = ${orgId} limit 1) p, (select id from stages where organisation_id = ${orgId} limit 1) s from lead_sources where organisation_id = ${orgId}`;
    const [c] = await owner`select id from contacts where organisation_id = ${orgId} limit 1`;
    const values = Array.from({ length: 600 }, (_, i) => ({
      organisation_id: orgId,
      code: `TLB-${i}`,
      contact_id: c!.id,
      source_id: src!.id,
      pipeline_id: src!.p,
      stage_id: src!.s,
      status: 'open',
      intent: 'rent',
      segment: 'residential',
      bhk_min: 1 + (i % 3),
      bhk_max: 1 + (i % 3),
      rent_max_paise: (70_000 + (i % 10) * 5000) * L,
      micro_market_ids: `{${[ids.lok, ids.osh, ids.kan][i % 3]}}`,
    }));
    await owner`insert into leads ${owner(values)}`;
    const stats = await asOrg((tx) => computeForListing(tx, orgId, ids.listingNear));
    expect(stats.candidates).toBeGreaterThan(100);
    expect(stats.ms).toBeLessThan(200);
  });
});
