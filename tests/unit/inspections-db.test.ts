// Against the demo database: the deposit lane's deduction interface and the overdue key alert (once per checkout).
import { and, eq, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/realtime/server', () => ({ publish: vi.fn(async () => {}), toastUser: vi.fn(async () => {}), topics: {} }));

import { ownerDb, withOrg } from '@/db/client';
import * as s from '@/db/schema';
import { deductionSuggestion } from '@/modules/inspections';
import { keysOverdueTick } from '@/modules/keys/jobs';

const run = process.env.DATABASE_URL && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('property ops against the demo data', () => {
  it('suggests deductions for a lease with a completed move-out', async () => {
    const db = ownerDb();
    const [row] = await db
      .select({ leaseId: s.inspections.leaseId, orgId: s.inspections.organisationId })
      .from(s.inspections)
      .where(and(eq(s.inspections.kind, 'move_out'), sql`${s.inspections.completedAt} is not null`))
      .limit(1);
    if (!row?.leaseId) return; // seed without leases
    const r = await withOrg({ orgId: row.orgId }, (tx) => deductionSuggestion(tx, row.leaseId!));
    expect(r).not.toBeNull();
    expect(r!.moveOut.completed).toBe(true);
    expect(r!.moveIn).not.toBeNull();
    expect(r!.items.length).toBeGreaterThan(0);
    expect(r!.items.every((i) => i.suggestedPaise >= 0)).toBe(true);
    expect(r!.suggestedTotalPaise).toBeGreaterThan(0);
    expect(r!.agreedDamagesPaise).toBe(5_000_00);
  });

  it('returns null for a lease without a move-out', async () => {
    const db = ownerDb();
    const [l] = (await db.execute(sql`select l.id, l.organisation_id from leases l where not exists (select 1 from inspections i where i.lease_id = l.id and i.kind = 'move_out') limit 1`)) as unknown as { id: string; organisation_id: string }[];
    if (!l) return;
    expect(await withOrg({ orgId: l.organisation_id }, (tx) => deductionSuggestion(tx, l.id))).toBeNull();
  });

  it('alerts once per overdue checkout', async () => {
    const db = ownerDb();
    const first = await keysOverdueTick();
    const second = await keysOverdueTick();
    expect(second.alerted).toBe(0);
    const [n] = (await db.execute(sql`select count(*)::int as n from notifications where type = 'key_overdue'`)) as unknown as { n: number }[];
    expect(n!.n).toBeGreaterThanOrEqual(first.alerted);
    expect(n!.n).toBeGreaterThan(0);
  });
});
