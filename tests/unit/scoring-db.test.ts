// recomputeLeadScore against the seeded DB as app_user (RLS on). Runs inside a transaction that is rolled back.
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import type { Tx } from '@/db/client';
import { latestScore, recomputeLeadScore } from '@/modules/scoring/queries';

vi.mock('server-only', () => ({}));

const ownerUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;
const run = ownerUrl && appUrl ? describe : describe.skip;

class Rollback extends Error {}

run('lead scoring in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const app = postgres(appUrl!, { max: 1, onnotice: () => {} });
  const appDb = drizzle(app, { schema, casing: 'snake_case' });
  afterAll(async () => {
    await owner.end();
    await app.end();
  });

  it('scores a seeded lead, stores the breakdown and updates the lead', async () => {
    const [lead] = await owner<{ id: string; organisation_id: string }[]>`
      select id, organisation_id from leads where deleted_at is null and status in ('new','open') limit 1`;
    if (!lead) return; // no seed
    let checked = false;
    await appDb
      .transaction(async (raw) => {
        const tx = raw as unknown as Tx;
        await tx.execute(sql`select set_config('app.org_id', ${lead.organisation_id}, true)`);
        const t0 = performance.now();
        const r = await recomputeLeadScore(tx, lead.organisation_id, lead.id);
        const ms = performance.now() - t0;
        expect(r).not.toBeNull();
        expect(r!.score).toBeGreaterThanOrEqual(0);
        expect(r!.score).toBeLessThanOrEqual(100);
        expect(['hot', 'warm', 'cold']).toContain(r!.temperature);
        expect(r!.factors.length).toBeGreaterThanOrEqual(6);
        expect(ms).toBeLessThan(500);
        const latest = await latestScore(tx, lead.id);
        expect(latest?.factors.map((f) => f.factor)).toEqual(r!.factors.map((f) => f.factor));
        const [row] = await tx.execute<{ score: number; temperature: string }>(sql`select score, temperature from leads where id = ${lead.id}`);
        expect(Number(row!.score)).toBe(r!.score);
        expect(row!.temperature).toBe(r!.temperature);
        // A second run with no change in inputs reports no change.
        const again = await recomputeLeadScore(tx, lead.organisation_id, lead.id);
        expect(again!.changed).toBe(false);
        checked = true;
        throw new Rollback();
      })
      .catch((e: unknown) => {
        if (!(e instanceof Rollback)) throw e;
      });
    expect(checked).toBe(true);
  });
});
