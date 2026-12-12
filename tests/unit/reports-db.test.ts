// M14 lane D against the seeded database as app_user (RLS on): every prebuilt report runs for the director,
// scope narrows an agent to their own rows, ownerless reports are hidden from agents, and the custom builder runs.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey } from '@/lib/auth/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

vi.mock('server-only', () => ({}));
const enqueued: { name: string; data: unknown }[] = [];
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async (name: string, data: unknown) => { enqueued.push({ name, data }); return 'job'; }) }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('reports in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  const users: Record<string, string> = {};
  const now = new Date();
  const sessionAs = (key: string, role: RoleKey, teamIds: string[] = []) => ({
    userId: users[key]!, orgId, permissions: DEFAULT_PERMISSIONS[role], isSuperAdmin: false, teamIds, branchId: null,
  });

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    for (const k of ['meghna', 'accounts']) {
      const [u] = await owner`select id from users where organisation_id = ${orgId} and email = ${`${k}@example.com`}`;
      users[k] = u!.id as string;
    }
    // The agent who owns the most leads.
    const [a] = await owner`select owner_user_id as id from leads where organisation_id = ${orgId} and owner_user_id is not null and deleted_at is null group by 1 order by count(*) desc limit 1`;
    users.agent = a!.id as string;
  });
  afterAll(async () => {
    await owner.end();
  });

  it('runs every prebuilt report for the director over a year', async () => {
    const { REPORTS, runReport } = await import('@/modules/reports/run');
    expect(REPORTS.length).toBeGreaterThanOrEqual(30);
    const s = sessionAs('meghna', 'director');
    const failures: string[] = [];
    let withRows = 0;
    for (const r of REPORTS) {
      try {
        const res = await runReport(s, r.key, { preset: 'custom', from: '2025-12-01', to: '2027-01-31' }, now);
        expect(res, r.key).not.toBeNull();
        if (res!.rows.length) withRows++;
        for (const row of res!.rows) expect(Object.keys(row).sort()).toEqual(r.columns.map((c) => c.key).sort());
      } catch (e) {
        failures.push(`${r.key}: ${(e as Error).message}`);
      }
    }
    expect(failures).toEqual([]);
    expect(withRows).toBeGreaterThanOrEqual(25);
  });

  it('keeps an agent to their own leads and hides org-wide money reports', async () => {
    const { runReport, availableReports } = await import('@/modules/reports/run');
    const dir = await runReport(sessionAs('meghna', 'director'), 'leads_by_source', { preset: 'fy' }, now);
    const agent = sessionAs('agent', 'agent');
    const mine = await runReport(agent, 'leads_by_source', { preset: 'fy' }, now);
    const [cnt] = (await owner`select count(*)::int as n from leads where organisation_id = ${orgId} and owner_user_id = ${users.agent!} and deleted_at is null
      and created_at >= (${mine!.from}::date::timestamp at time zone 'Asia/Kolkata') and created_at < ((${mine!.to}::date + 1)::timestamp at time zone 'Asia/Kolkata')`) as unknown as { n: number }[];
    const n = cnt!.n;
    expect(mine!.rows.reduce((a, r) => a + Number(r.leads), 0)).toBe(n);
    expect(dir!.rows.reduce((a, r) => a + Number(r.leads), 0)).toBeGreaterThan(n);
    const keys = availableReports(agent).map((r) => r.key);
    expect(keys).toContain('leads_by_source');
    expect(keys).not.toContain('payments_by_mode');
    expect(keys).not.toContain('campaign_roi');
    expect(await runReport(agent, 'payments_by_mode', {}, now)).toBeNull();
    // Accounts sees money but not lead reports beyond its modules.
    const acc = availableReports(sessionAs('accounts', 'accounts')).map((r) => r.key);
    expect(acc).toContain('payments_by_mode');
    expect(acc).not.toContain('leads_by_source');
  });

  it('agent filter narrows a director report to one person', async () => {
    const { runReport } = await import('@/modules/reports/run');
    const all = await runReport(sessionAs('meghna', 'director'), 'calls_by_agent', { preset: 'fy' }, now);
    const one = await runReport(sessionAs('meghna', 'director'), 'calls_by_agent', { preset: 'fy', agent: users.agent }, now);
    expect(one!.rows.length).toBeLessThanOrEqual(1);
    expect(all!.rows.length).toBeGreaterThanOrEqual(one!.rows.length);
    // Not a uuid: ignored rather than injected.
    const bad = await runReport(sessionAs('meghna', 'director'), 'calls_by_agent', { preset: 'fy', agent: `x' or 1=1 --` }, now);
    expect(bad!.rows.length).toBe(all!.rows.length);
  });

  it('runs custom summary and list reports, and binds filter values', async () => {
    const { withOrg } = await import('@/db/client');
    const { runCustomTx } = await import('@/modules/reports/run');
    const s = sessionAs('meghna', 'director');
    const res = await withOrg({ orgId, userId: s.userId }, (tx) =>
      runCustomTx(tx, s, { object: 'leads', mode: 'summary', groupBy: ['source'], measures: ['count', 'won', 'conversion'], filters: [], chart: 'bar' }, 'Test', { preset: 'fy' }, now));
    expect(res!.columns.map((c) => c.key)).toEqual(['source', 'count', 'won', 'conversion']);
    expect(res!.rows.length).toBeGreaterThan(0);
    expect(res!.chart).toEqual({ type: 'bar', x: 'source', y: ['count', 'won'] });
    const first = String(res!.rows[0]!.source);
    const filtered = await withOrg({ orgId, userId: s.userId }, (tx) =>
      runCustomTx(tx, s, { object: 'leads', mode: 'summary', groupBy: ['status'], measures: ['count'], filters: [{ field: 'source', value: first }], chart: 'none' }, 'T', { preset: 'fy' }, now));
    expect(filtered!.rows.reduce((a, r) => a + Number(r.count), 0)).toBe(Number(res!.rows[0]!.count));
    const injected = await withOrg({ orgId, userId: s.userId }, (tx) =>
      runCustomTx(tx, s, { object: 'leads', mode: 'summary', groupBy: ['status'], measures: ['count'], filters: [{ field: 'source', value: `x' or '1'='1` }] }, 'T', { preset: 'fy' }, now));
    expect(injected!.rows).toEqual([]);
    const list = await withOrg({ orgId, userId: s.userId }, (tx) =>
      runCustomTx(tx, s, { object: 'calls', mode: 'list', fields: ['agent', 'started', 'talk'] }, 'T', { preset: 'fy' }, now));
    expect(list!.columns.map((c) => c.key)).toEqual(['agent', 'started', 'talk']);
    // Unknown keys are refused, not interpolated.
    expect(await withOrg({ orgId, userId: s.userId }, (tx) => runCustomTx(tx, s, { object: 'leads', groupBy: ['phone'], measures: ['count'] }, 'T', {}, now))).toBeNull();
    for (const ent of ['visits', 'listings', 'bookings', 'commissions', 'leases', 'tasks']) {
      const { ENTITY_BY_KEY } = await import('@/modules/reports/custom');
      const e = ENTITY_BY_KEY.get(ent)!;
      const r = await withOrg({ orgId, userId: s.userId }, (tx) =>
        runCustomTx(tx, s, { object: ent, groupBy: [e.dims[0]!.key], measures: e.measures.map((m) => m.key) }, 'T', { preset: 'custom', from: '2025-01-01', to: '2027-12-31' }, now));
      expect(r, ent).not.toBeNull();
      const l = await withOrg({ orgId, userId: s.userId }, (tx) =>
        runCustomTx(tx, s, { object: ent, mode: 'list', fields: [...e.dims, ...e.fields].map((f) => f.key) }, 'T', { preset: 'fy' }, now));
      expect(l, `${ent} list`).not.toBeNull();
    }
  });

  it('a due schedule is claimed once, then runs as each recipient: money report to the director, nothing for an agent', async () => {
    const { reportScheduleTick, runSchedule } = await import('@/modules/reports/jobs');
    const { listMailbox } = await import('@/integrations/email');
    const [r] = await owner`
      insert into reports (organisation_id, key, name, object, definition, is_system, visibility)
      values (${orgId}, 'payments_by_mode', 'Payments by mode', 'finance', '{"fields":[],"filters":{}}'::jsonb, true, 'org')
      on conflict (organisation_id, key) do update set deleted_at = null returning id`;
    const [sc] = await owner`
      insert into report_schedules (organisation_id, report_id, cron, channels, recipient_user_ids, is_active, next_run_at, created_by)
      values (${orgId}, ${r!.id}, '0 8 * * *', ${['email', 'whatsapp']}, ${[users.meghna!, users.agent!]}::uuid[], true, now() - interval '1 minute', ${users.meghna!})
      returning id`;
    try {
      enqueued.length = 0;
      const t1 = await reportScheduleTick(new Date());
      const t2 = await reportScheduleTick(new Date());
      expect(t1.queued).toBeGreaterThanOrEqual(1);
      expect(enqueued.filter((e) => (e.data as { scheduleId: string }).scheduleId === sc!.id)).toHaveLength(1);
      expect(t2.queued).toBe(0);
      const res = await runSchedule(orgId, sc!.id as string, new Date());
      expect(res!.sent.some((x) => x.userId === users.meghna && x.channel === 'email')).toBe(true);
      expect(res!.skipped).toContainEqual({ userId: users.agent, reason: 'no access' });
      const mails = await listMailbox(20);
      expect(mails.some((m) => m.subject.startsWith('Payments by mode') && m.to.email === 'meghna@example.com' && m.html.includes('/app/reports/payments_by_mode'))).toBe(true);
      const [row] = await owner`select last_run_at, next_run_at > now() as future from report_schedules where id = ${sc!.id}`;
      expect(row!.last_run_at).not.toBeNull();
      expect(row!.future).toBe(true);
      const [audit] = await owner`select summary from audit_logs where entity_type = 'report_schedules' and entity_id = ${sc!.id} and action = 'send'`;
      expect(String(audit!.summary)).toContain('Payments by mode');
    } finally {
      await owner`delete from report_schedules where id = ${sc!.id}`;
    }
  });
});
