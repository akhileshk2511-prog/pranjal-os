// Unit holds against Postgres as app_user (RLS on): expired holds release, booking respects holds, races lose cleanly.
// Uses its own throwaway organisation so the demo seed is untouched.
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import type { Tx } from '@/db/client';
import { getUnit, markBooked, releaseBooked, releaseExpiredHolds, releaseHold } from '@/modules/inventory';
import { expireHolds } from '@/modules/inventory/jobs';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/realtime/server', () => ({ publish: vi.fn(async () => {}), toastUser: vi.fn(async () => {}) }));

const ownerUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;
const run = ownerUrl && appUrl ? describe : describe.skip;

run('unit holds in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const ownerDb = drizzle(owner, { schema, casing: 'snake_case' });
  const app = postgres(appUrl!, { max: 3, onnotice: () => {} });
  const appDb = drizzle(app, { schema, casing: 'snake_case' });
  const tag = `holds-test-${Date.now()}`;
  let orgId = '';
  let projectId = '';
  const u: string[] = [];

  async function asOrg<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
      return fn(tx as unknown as Tx);
    });
  }

  beforeAll(async () => {
    const s = schema;
    const [org] = await ownerDb.insert(s.organisations).values({ name: 'Holds Test Org', slug: tag }).returning();
    orgId = org!.id;
    const [mm] = await ownerDb.insert(s.microMarkets).values({ organisationId: orgId, name: 'Test market', slug: 'test-market' }).returning();
    const [p] = await ownerDb.insert(s.projects).values({ organisationId: orgId, name: 'Test project (fake)', slug: 'test-project', microMarketId: mm!.id, status: 'launched' }).returning();
    projectId = p!.id;
    const [t] = await ownerDb.insert(s.towers).values({ organisationId: orgId, projectId, name: 'T1', floorsCount: 2 }).returning();
    const [f] = await ownerDb.insert(s.floors).values({ organisationId: orgId, towerId: t!.id, number: 1 }).returning();
    const rows = await ownerDb
      .insert(s.units)
      .values(['101', '102', '103', '104'].map((n) => ({ organisationId: orgId, projectId, towerId: t!.id, floorId: f!.id, unitNumber: n, status: 'available' as const })))
      .returning({ id: s.units.id });
    u.push(...rows.map((r) => r.id));
    const past = new Date(Date.now() - 60_000);
    const future = new Date(Date.now() + 3_600_000);
    await ownerDb.update(s.units).set({ status: 'hold', holdExpiresAt: past }).where(sql`id = ${u[0]}`);
    await ownerDb.update(s.units).set({ status: 'hold', holdExpiresAt: future }).where(sql`id = ${u[1]}`);
    await ownerDb.insert(s.unitHolds).values([
      { organisationId: orgId, unitId: u[0]!, expiresAt: past },
      { organisationId: orgId, unitId: u[1]!, expiresAt: future },
    ]);
  });

  afterAll(async () => {
    await owner`delete from organisations where id = ${orgId}`;
    await owner.end();
    await app.end();
  });

  it('releases only expired holds, and closes the hold record', async () => {
    const released = await asOrg((tx) => releaseExpiredHolds(tx, projectId));
    expect(released.map((r) => r.change.id)).toEqual([u[0]]);
    expect(released[0]!.change.status).toBe('available');
    const [h] = await owner<{ release_reason: string | null }[]>`select release_reason from unit_holds where unit_id = ${u[0]!}`;
    expect(h!.release_reason).toBe('expired');
    expect((await asOrg((tx) => getUnit(tx, u[1]!)))!.status).toBe('hold');
    expect(await asOrg((tx) => releaseExpiredHolds(tx, projectId))).toEqual([]);
  });

  it('the expiry job sweeps the org', async () => {
    await owner`update units set hold_expires_at = now() - interval '1 second' where id = ${u[1]!}`;
    expect(await expireHolds(orgId)).toBe(1);
    expect((await asOrg((tx) => getUnit(tx, u[1]!)))!.status).toBe('available');
  });

  it('books an available unit once; a second booking fails; cancelling puts it back', async () => {
    const c = await asOrg((tx) => markBooked(tx, u[2]!));
    expect(c.status).toBe('booked');
    await expect(asOrg((tx) => markBooked(tx, u[2]!))).rejects.toThrow(/already booked/);
    const back = await asOrg((tx) => releaseBooked(tx, u[2]!));
    expect(back?.status).toBe('available');
    expect(back!.version).toBeGreaterThan(c.version);
  });

  it('manual release only touches held units, and two parallel releases do not both win', async () => {
    await owner`update units set status = 'hold', hold_expires_at = now() + interval '1 hour' where id = ${u[3]!}`;
    const [a, b] = await Promise.all([asOrg((tx) => releaseHold(tx, u[3]!, 'manual')), asOrg((tx) => releaseHold(tx, u[3]!, 'manual'))]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(await asOrg((tx) => releaseHold(tx, u[3]!, 'manual'))).toBeNull();
  });

  it('RLS hides units from another organisation', async () => {
    const other = await appDb.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.org_id', ${'00000000-0000-0000-0000-000000000000'}, true)`);
      return getUnit(tx as unknown as Tx, u[0]!);
    });
    expect(other).toBeNull();
  });
});
