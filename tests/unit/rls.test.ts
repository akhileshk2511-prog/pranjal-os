// Proves tenant isolation at the database level, connecting as the runtime role (app_user).
// Needs DATABASE_URL (owner) and DATABASE_URL_APP (app_user) with migrations applied (pnpm db:reset).
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';

const ownerUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;
const run = ownerUrl && appUrl ? describe : describe.skip;

run('row-level security', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const app = postgres(appUrl!, { max: 1, onnotice: () => {} });
  const appDb = drizzle(app, { schema, casing: 'snake_case' });
  const tag = `rls-test-${Date.now()}`;
  let orgA = '';
  let orgB = '';

  beforeAll(async () => {
    const [a] = await owner`insert into organisations (name, slug) values ('RLS Org A', ${tag + '-a'}) returning id`;
    const [b] = await owner`insert into organisations (name, slug) values ('RLS Org B', ${tag + '-b'}) returning id`;
    orgA = a!.id as string;
    orgB = b!.id as string;
    await owner`insert into branches (organisation_id, name, code) values (${orgA}, 'A branch', 'A1'), (${orgB}, 'B branch', 'B1')`;
  });

  afterAll(async () => {
    await owner`delete from branches where organisation_id in (${orgA}, ${orgB})`;
    await owner`delete from organisations where id in (${orgA}, ${orgB})`;
    await owner.end();
    await app.end();
  });

  async function asOrg<T>(orgId: string, fn: (tx: typeof appDb) => Promise<T>): Promise<T> {
    return appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
      return fn(tx as unknown as typeof appDb);
    });
  }

  it('runs as a role that cannot bypass RLS', async () => {
    const [r] = await app`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`;
    expect(r).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it('org A sees only its own rows', async () => {
    const rows = await asOrg(orgA, (tx) => tx.select({ org: schema.branches.organisationId }).from(schema.branches));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.org === orgA)).toBe(true);
  });

  it('org A cannot read org B by id', async () => {
    const rows = await asOrg(orgA, (tx) => tx.execute(sql`select id from branches where organisation_id = ${orgB}`));
    expect(rows.length).toBe(0);
  });

  it('org A cannot write rows into org B', async () => {
    const err = await asOrg(orgA, (tx) =>
      tx.execute(sql`insert into branches (organisation_id, name, code) values (${orgB}, 'sneaky', 'X9')`),
    ).then(
      () => null,
      (e: unknown) => e as Error & { cause?: Error },
    );
    expect(err).not.toBeNull();
    expect(String(err?.cause?.message ?? err?.message)).toMatch(/row-level security/);
  });

  it('queries outside withOrg return nothing', async () => {
    const rows = await app`select id from branches`;
    expect(rows.length).toBe(0);
    const orgs = await app`select id from organisations`;
    expect(orgs.length).toBe(0);
  });
});
