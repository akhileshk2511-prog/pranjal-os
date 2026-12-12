// M14 lane C against the seeded database as app_user (RLS on): rollups match the source tables, the view is tenant
// scoped, agents only see their own numbers, drill-down lists agree with tiles, and a new lead shows after a refresh.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {}, refresh: () => {} }));

const ownerUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;
const run = ownerUrl && appUrl ? describe : describe.skip;

run('dashboards and rollups in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const app = postgres(appUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  const users: Record<string, string> = {};
  const created: string[] = [];

  function session(key: string, role: RoleKey): Session {
    return {
      sessionId: 'test', userId: users[key]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${key}`,
      email: `${key}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  }

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    for (const k of ['meghna', 'asha', 'accounts']) {
      const [u] = await owner`select id from users where organisation_id = ${orgId} and email = ${`${k}@example.com`}`;
      users[k] = u!.id as string;
    }
    await owner`select refresh_rollups(0)`;
  });

  afterAll(async () => {
    for (const id of created) {
      await owner`delete from activities where lead_id = ${id}`.catch(() => {});
      await owner`delete from leads where id = ${id}`;
    }
    if (created.length) await owner`select refresh_rollups(0)`;
    await owner.end();
    await app.end();
  });

  it('app_user cannot read the materialised view, and the view is filtered to the current org', async () => {
    await expect(app`select count(*) from rollup_daily_mv`).rejects.toThrow(/permission denied/);
    const other = await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', '00000000-0000-0000-0000-00000000abcd', true)`;
      return tx`select count(*)::int as n from rollup_daily`;
    });
    expect(other[0]!.n).toBe(0);
    const mine = await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${orgId}, true)`;
      return tx`select count(*)::int as n from rollup_daily`;
    });
    expect(mine[0]!.n).toBeGreaterThan(0);
  });

  it('rollup totals equal the source tables (leads, calls, visits done)', async () => {
    const [r] = await owner`
      select
        (select coalesce(sum(value), 0)::int from rollup_daily_mv where organisation_id = ${orgId} and metric = 'leads_new') as r_leads,
        (select count(*)::int from leads where organisation_id = ${orgId} and deleted_at is null) as leads,
        (select coalesce(sum(value), 0)::int from rollup_daily_mv where organisation_id = ${orgId} and metric = 'calls_out') as r_calls,
        (select count(*)::int from calls where organisation_id = ${orgId} and deleted_at is null and direction = 'outbound' and started_at is not null) as calls,
        (select coalesce(sum(value), 0)::int from rollup_daily_mv where organisation_id = ${orgId} and metric = 'visits_done') as r_visits,
        (select count(*)::int from visits where organisation_id = ${orgId} and deleted_at is null and status = 'completed') as visits`;
    expect(r!.r_leads).toBe(r!.leads);
    expect(r!.r_calls).toBe(r!.calls);
    expect(r!.r_visits).toBe(r!.visits);
  });

  it('director sees the firm, an agent only their own leads; drill lists agree with the tile', async () => {
    const { loadTiles, drillTile } = await import('@/modules/dashboards/queries');
    const { periodRange } = await import('@/modules/dashboards/period');
    const p = periodRange('90d');
    const [firm] = await owner`select count(*)::int as n from leads where organisation_id = ${orgId} and deleted_at is null
      and (created_at at time zone 'Asia/Kolkata')::date between ${p.from}::date and ${p.to}::date`;
    const [own] = await owner`select count(*)::int as n from leads where organisation_id = ${orgId} and deleted_at is null and owner_user_id = ${users.asha!}
      and (created_at at time zone 'Asia/Kolkata')::date between ${p.from}::date and ${p.to}::date`;
    const dir = await loadTiles(session('meghna', 'director'), ['leads_new', 'ad_spend'], p);
    const agent = await loadTiles(session('asha', 'agent'), ['leads_new', 'ad_spend', 'collections'], p);
    const v = (t: typeof dir, k: string) => { const x = t.find((d) => d.def.key === k)!.value; return x.kind === 'kpi' ? x.value : NaN; };
    expect(v(dir, 'leads_new')).toBe(firm!.n);
    expect(v(agent, 'leads_new')).toBe(own!.n);
    expect(own!.n).toBeLessThan(firm!.n);
    // Agents have no ads or payments permission, so those tiles are dropped.
    expect(agent.map((t) => t.def.key)).toEqual(['leads_new']);
    expect(dir.find((t) => t.def.key === 'leads_new')!.value).toMatchObject({ kind: 'kpi', spark: expect.any(Array) });

    const drill = await drillTile(session('asha', 'agent'), 'leads_new', p);
    expect(drill!.rows.length).toBe(Math.min(own!.n, 200));
    expect(drill!.columns[0]).toBe('Lead');
    expect(await drillTile(session('asha', 'agent'), 'collections', p)).toBeNull();
  });

  it('every role dashboard loads, and now tiles reflect live data', async () => {
    const { loadDashboard } = await import('@/modules/dashboards/queries');
    const { periodRange } = await import('@/modules/dashboards/period');
    for (const [key, who, role] of [['director', 'meghna', 'director'], ['agent', 'asha', 'agent'], ['accounts', 'accounts', 'accounts']] as const) {
      const d = await loadDashboard(session(who, role), key, periodRange('30d'));
      expect(d.tiles.length, key).toBeGreaterThan(3);
      expect(d.refreshedAt).toBeTruthy();
    }
    const d = await loadDashboard(session('meghna', 'director'), 'director', periodRange('30d'));
    const funnel = d.tiles.find((t) => t.def.key === 'pipeline_funnel')!.value;
    expect(funnel.kind).toBe('funnel');
    if (funnel.kind === 'funnel') expect(funnel.steps.length).toBeGreaterThan(1);
  });

  it('a new lead shows on the tile after the rollup refresh', async () => {
    const { loadTiles } = await import('@/modules/dashboards/queries');
    const { periodRange } = await import('@/modules/dashboards/period');
    const p = periodRange('today');
    const s = session('meghna', 'director');
    const before = (await loadTiles(s, ['leads_new'], p))[0]!.value;
    const [row] = await owner`insert into leads (organisation_id, code, contact_id, pipeline_id, stage_id, source_id, intent, segment, status)
      select organisation_id, ${`L-T${Date.now() % 1_000_000}`}, contact_id, pipeline_id, stage_id, source_id, intent, segment, 'new'
      from leads where organisation_id = ${orgId} and deleted_at is null limit 1 returning id`;
    created.push(row!.id as string);
    await owner`select refresh_rollups(0)`;
    const after = (await loadTiles(s, ['leads_new'], p))[0]!.value;
    expect(after.kind === 'kpi' && before.kind === 'kpi' ? (after.value ?? 0) - (before.value ?? 0) : NaN).toBe(1);
  });
});
