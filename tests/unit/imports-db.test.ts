// Runs the 200-row listings fixture through runImport (dry run, then real) against Postgres with RLS on.
// Uses its own throwaway organisation, so it does not depend on (or disturb) the demo seed.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import { stopBoss } from '@/lib/jobs/boss';
import { DRY_RUN_FLAG, FILE_FLAG, NAME_FLAG, runImport, storeImportFile } from '@/modules/imports/server';
import { parseCsv, suggestMapping } from '@/modules/imports/parse';
import { listingsSpec } from '@/modules/imports/targets/listings-spec';

vi.mock('server-only', () => ({}));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;
const fixture = readFileSync(new URL('../fixtures/listings-200.csv', import.meta.url));

run('listing import in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const db = drizzle(owner, { schema, casing: 'snake_case' });
  const tag = `import-test-${Date.now()}`;
  let userId: string = randomUUID();
  let orgId = '';
  let importId = '';

  beforeAll(async () => {
    const [org] = await db.insert(schema.organisations).values({ name: 'Import Test Org', slug: tag }).returning();
    orgId = org!.id;
    const [role] = await db.insert(schema.roles).values({ organisationId: orgId, key: 'agent', name: 'Agent' }).returning();
    const [user] = await db
      .insert(schema.users)
      .values({ organisationId: orgId, email: `${tag}@example.com`, fullName: 'Import Tester', roleId: role!.id })
      .returning();
    userId = user!.id;
    const names = ['Lokhandwala', 'Oshiwara', 'Versova', 'Four Bungalows', 'Seven Bungalows', 'Veera Desai Road', 'Yari Road', 'Azad Nagar', 'DN Nagar', 'JVLR'];
    await db.insert(schema.microMarkets).values(names.map((name) => ({ organisationId: orgId, name, slug: name.toLowerCase().replace(/ /g, '-') })));
    const [imp] = await db.insert(schema.imports).values({ organisationId: orgId, entity: 'listings', totalRows: 200, createdBy: userId }).returning();
    importId = imp!.id;
    const key = await storeImportFile(orgId, importId, 'listings-200.csv', fixture);
    const sheet = parseCsv(fixture.toString('utf8'));
    const mapping = suggestMapping(sheet.headers, listingsSpec.fields);
    await db
      .update(schema.imports)
      .set({ mapping: { ...mapping, [FILE_FLAG]: key, [NAME_FLAG]: 'listings-200.csv', [DRY_RUN_FLAG]: 'true' } })
      .where(eq(schema.imports.id, importId));
  });

  afterAll(async () => {
    await owner`delete from organisations where id = ${orgId}`;
    await owner.end();
    await stopBoss();
  });

  it('dry run validates everything and writes nothing', async () => {
    const p = await runImport(orgId, userId, importId);
    expect(p).toMatchObject({ status: 'succeeded', dryRun: true, total: 200, processed: 200, created: 185, errors: 15 });
    const [{ n }] = (await owner`select count(*)::int as n from listings where organisation_id = ${orgId}`) as unknown as [{ n: number }];
    expect(n).toBe(0);
  });

  it('real run creates listings, owners and an error report', async () => {
    await owner`update imports set mapping = mapping || '{"__dryRun":"false"}'::jsonb where id = ${importId}`;
    const t0 = performance.now();
    const p = await runImport(orgId, userId, importId);
    const ms = performance.now() - t0;
    expect(p).toMatchObject({ status: 'succeeded', dryRun: false, created: 185, errors: 15 });
    expect(ms).toBeLessThan(15_000);
    const rows = await owner`select code, status, listing_type from listings where organisation_id = ${orgId} order by code`;
    expect(rows).toHaveLength(185);
    expect(rows.every((r) => /^PP-[A-Z]-\d+$/.test(String(r.code)) && r.status === 'draft')).toBe(true);
    const [{ n: owners }] = (await owner`select count(*)::int as n from contacts where organisation_id = ${orgId}`) as unknown as [{ n: number }];
    expect(owners).toBe(185);
    const [job] = await owner`select status, created_rows, error_rows from imports where id = ${importId}`;
    expect(job!.status).toBe('succeeded');
    const errs = job!.error_rows as { row: number; error: string }[];
    expect(errs).toHaveLength(15);
    expect(errs.some((e) => e.error.startsWith('Area: "Atlantis"'))).toBe(true);
  });
});
