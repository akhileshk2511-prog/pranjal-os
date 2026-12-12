// M16-D: every tenant table is isolated by organisation, and app_user really sees nothing without app.org_id.
import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { auditRls } from '@/lib/security/rls-audit';

const ownerUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;
const run = ownerUrl && appUrl ? describe : describe.skip;

run('RLS audit', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const app = postgres(appUrl!, { max: 1, onnotice: () => {} });
  afterAll(async () => {
    await owner.end();
    await app.end();
  });

  it('finds no tenant table without an org policy, and app_user cannot bypass RLS', async () => {
    const { checked, problems } = await auditRls(owner);
    expect(problems).toEqual([]);
    expect(checked).toBeGreaterThan(100);
  });

  it('app_user reads no tenant rows without an org, and only its org with one', async () => {
    const none = await app.begin(async (tx) => tx<{ n: number }[]>`select count(*)::int as n from leads`);
    expect(none[0]!.n).toBe(0);
    const [org] = await owner<{ id: string }[]>`select id from organisations order by created_at limit 1`;
    if (!org) return;
    const scoped = await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${org.id}, true)`;
      return tx<{ n: number; other: number }[]>`select count(*)::int as n, count(*) filter (where organisation_id <> ${org.id})::int as other from leads`;
    });
    expect(scoped[0]!.other).toBe(0);
  });
});
