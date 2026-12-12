// M15 lane B against the seeded database as app_user (RLS on): plain-language search and reports, daily briefing,
// data-quality fixes, price suggestion and the MCP tools (scopes, record visibility, audit). Offline AI only.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Session } from '@/lib/auth/types';

const current: { session: Session | null } = { session: null };
vi.mock('@/lib/auth', () => ({
  requireSession: async () => {
    if (!current.session) throw new Error('no session');
    return current.session;
  },
  getSession: async () => current.session,
  requestMeta: async () => ({ ip: '127.0.0.9', userAgent: 'vitest' }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {} }));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => {}) }));
vi.mock('@/lib/realtime/server', () => ({
  publish: vi.fn(async () => {}),
  toastUser: vi.fn(async () => {}),
  topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}`, board: (o: string, p: string) => `org:${o}:board:${p}` },
}));
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async () => 'job') }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('M15 AI search, reports, briefing, data quality, pricing and MCP', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  let director: Session;
  let agent: Session;
  const createdTasks: string[] = [];
  const createdActivities: string[] = [];
  let badContactId = '';
  const keyIds: string[] = [];

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const { sessionForUserId } = await import('@/modules/mcp/principal');
    const [d] = await owner`select id from users where organisation_id = ${orgId} and email = 'meghna@example.com'`;
    const [a] = await owner`select id from users where organisation_id = ${orgId} and email = 'asha@example.com'`;
    director = (await sessionForUserId(d!.id as string, orgId, 'test'))!;
    agent = (await sessionForUserId(a!.id as string, orgId, 'test'))!;
    expect(director.roleKey).toBe('director');
    expect(agent.roleKey).toBe('agent');
  });

  afterAll(async () => {
    await owner`delete from audit_logs where entity_id = any(${[...createdTasks, ...createdActivities]}::uuid[])`.catch(() => {});
    if (createdTasks.length) await owner`delete from tasks where id = any(${createdTasks}::uuid[])`;
    if (createdActivities.length) await owner`delete from activities where id = any(${createdActivities}::uuid[])`;
    await owner`delete from ai_outputs where organisation_id = ${orgId} and created_at > now() - interval '1 hour' and kind in ('nl_search','nl_report','daily_briefing','data_quality','price_suggestion')`;
    if (badContactId) await owner`delete from contacts where id = ${badContactId}`;
    if (keyIds.length) await owner`delete from api_keys where id = any(${keyIds}::uuid[])`;
    await owner.end();
  });

  it('plain-language listing search returns matching listings with the interpretation stored', async () => {
    const { runNlSearch } = await import('@/modules/ai/nl-search/service');
    const r = await runNlSearch(director, '2 bhk on rent under 1.5 lakh');
    expect(r.target).toBe('listings');
    expect(r.provider).toBe('mock');
    expect(r.listings.length).toBeGreaterThan(0);
    for (const l of r.listings) {
      expect(l.listingType).toBe('rent');
      expect(l.bhk).toBe(2);
      expect(l.rentPaiseMonthly!).toBeLessThanOrEqual(1_50_000 * 100);
    }
    expect(r.aiOutputId).toBeTruthy();
    const [row] = await owner`select kind, status, output->'_meta'->>'promptVersion' as v from ai_outputs where id = ${r.aiOutputId}`;
    expect(row).toMatchObject({ kind: 'nl_search', status: 'auto_applied', v: 'nl-search-v1' });
  });

  it('lead search respects record visibility: an agent only sees their own leads', async () => {
    const { runNlSearch } = await import('@/modules/ai/nl-search/service');
    const all = await runNlSearch(director, 'open leads', { target: 'leads', limit: 200 });
    const mine = await runNlSearch(agent, 'open leads', { target: 'leads', limit: 200 });
    expect(all.leads.length).toBeGreaterThan(mine.leads.length);
    const codes = mine.leads.map((l) => l.code);
    if (codes.length) {
      const rows = await owner`select owner_user_id, presales_user_id from leads where code = any(${codes})`;
      for (const r of rows) expect([r.owner_user_id, r.presales_user_id]).toContain(agent.userId);
    }
    expect(JSON.stringify(mine.leads)).not.toMatch(/@example\.com|\+91/);
  });

  it('plain-language report runs through the custom report whitelist', async () => {
    const { runNlReport } = await import('@/modules/ai/nl-reports/service');
    const r = await runNlReport(director, 'leads by source in the last 90 days with conversion');
    expect(r.definition).toMatchObject({ object: 'leads', groupBy: ['source'], measures: ['count', 'conversion'] });
    expect(r.result?.rows.length).toBeGreaterThan(0);
  });

  it('daily briefing is made from facts, stored, and found again', async () => {
    const { withOrg } = await import('@/db/client');
    const { makeBriefingTx, latestBriefingTx } = await import('@/modules/ai/briefing/service');
    const made = await withOrg({ orgId, userId: agent.userId }, (tx) => makeBriefingTx(tx, agent));
    expect(made.briefing.headline).toContain('Asha');
    const again = await withOrg({ orgId, userId: agent.userId }, (tx) => latestBriefingTx(tx, agent));
    expect(again?.id).toBe(made.id);
    expect(JSON.stringify(made.briefing)).not.toMatch(/\+91|@example\.com|[–—]/);
  });

  it('data quality finds a badly saved phone and fixes it only when asked', async () => {
    const [c] = await owner`insert into contacts (organisation_id, kind, full_name, primary_phone, phone_normalized) values (${orgId}, 'person', 'Test Untidy Number', '090000 12345', null) returning id`;
    badContactId = c!.id as string;
    const { findIssues } = await import('@/modules/ai/data-quality/service');
    const issues = await findIssues(director);
    const phone = issues.find((i) => i.key === `phone:${badContactId}`);
    expect(phone?.fix?.value).toBe(badContactId);
    expect(phone?.detail).not.toContain('12345');
    current.session = director;
    const { fixPhone, dismissIssue } = await import('@/modules/ai/data-quality/actions');
    const r = await fixPhone({ contactId: badContactId });
    expect(r.ok).toBe(true);
    const [after] = await owner`select primary_phone, phone_normalized from contacts where id = ${badContactId}`;
    expect(after).toMatchObject({ primary_phone: '+919000012345', phone_normalized: '9000012345' });
    expect((await findIssues(director)).some((i) => i.key === `phone:${badContactId}`)).toBe(false);
    const other = issues.find((i) => i.kind === 'lead_missing_budget' || i.kind === 'listing_stale' || i.kind === 'lead_missing_area');
    if (other) {
      expect((await dismissIssue({ key: other.key })).ok).toBe(true);
      expect((await findIssues(director)).some((i) => i.key === other.key)).toBe(false);
    }
  });

  it('price suggestion uses comparables and explains itself', async () => {
    const [l] = await owner`
      select l.code from listings l where l.organisation_id = ${orgId} and l.deleted_at is null and l.listing_type = 'rent' and l.status = 'available' and l.carpet_sqft is not null
      order by (select count(*) from listings x where x.micro_market_id = l.micro_market_id and x.listing_type = 'rent') desc limit 1`;
    const { suggestListingPrice } = await import('@/modules/ai/pricing/service');
    const r = await suggestListingPrice(agent, l!.code as string);
    expect(r?.suggestion).not.toBeNull();
    expect(r!.suggestion!.monthly).toBe(true);
    expect(r!.suggestion!.lowPaise).toBeLessThanOrEqual(r!.suggestion!.suggestedPaise);
    expect(r!.suggestion!.highPaise).toBeGreaterThanOrEqual(r!.suggestion!.suggestedPaise);
    expect(r!.suggestion!.comps.every((c) => c.code !== l!.code)).toBe(true);
    expect(r!.explanation).toMatch(/comparable/);
  });

  it('MCP tools: scopes, visibility, safe writes with audit, no contact details', async () => {
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');
    const { buildMcpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js').then(async () => import('@/modules/mcp/server'));
    const connect = async (session: Session, scopes: string[]) => {
      const [k] = await owner`insert into api_keys (organisation_id, name, prefix, key_hash, scopes, created_by) values (${orgId}, 'mcp test', ${`pk_t${Math.random().toString(36).slice(2, 10)}`}, 'x', ${scopes}, ${session.userId}) returning id`;
      keyIds.push(k!.id as string);
      const server = buildMcpServer({ principal: { keyId: k!.id as string, orgId, name: 'mcp test', scopes }, session, ip: null, userAgent: 'vitest' });
      const [a, b] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'test', version: '1' });
      await Promise.all([server.connect(a), client.connect(b)]);
      return { client, keyId: k!.id as string };
    };
    const text = (r: unknown) => ((r as { content: { text: string }[] }).content[0]!.text);

    const ro = await connect(director, ['leads:read', 'listings:read']);
    const tools = (await ro.client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual(['add_note', 'ask_report', 'create_task', 'get_lead', 'list_my_tasks', 'search_leads', 'search_listings']);
    const s = await ro.client.callTool({ name: 'search_listings', arguments: { query: '3 bhk for sale' } });
    expect(JSON.parse(text(s)).listings.length).toBeGreaterThan(0);
    const denied = await ro.client.callTool({ name: 'create_task', arguments: { title: 'Should not exist' } });
    expect(denied.isError).toBe(true);
    expect(text(denied)).toContain('leads:write');

    const [someLead] = await owner`select code from leads where organisation_id = ${orgId} and deleted_at is null and owner_user_id <> ${agent.userId} and (presales_user_id is null or presales_user_id <> ${agent.userId}) limit 1`;
    const got = await ro.client.callTool({ name: 'get_lead', arguments: { code: someLead!.code } });
    expect(got.isError).toBeFalsy();
    expect(text(got)).not.toMatch(/\+91|@example\.com/);

    const rw = await connect(agent, ['leads:read', 'leads:write']);
    const hidden = await rw.client.callTool({ name: 'get_lead', arguments: { code: someLead!.code } });
    expect(hidden.isError).toBe(true);
    const [mine] = await owner`select code from leads where organisation_id = ${orgId} and deleted_at is null and owner_user_id = ${agent.userId} limit 1`;
    const t = await rw.client.callTool({ name: 'create_task', arguments: { title: 'Call back about the 2 bhk', leadCode: mine!.code, priority: 'high' } });
    const taskId = JSON.parse(text(t)).taskId as string;
    createdTasks.push(taskId);
    const [task] = await owner`select assignee_id, source, priority from tasks where id = ${taskId}`;
    expect(task).toMatchObject({ assignee_id: agent.userId, source: 'mcp', priority: 'high' });
    const n = await rw.client.callTool({ name: 'add_note', arguments: { leadCode: mine!.code, body: 'Client prefers evening calls' } });
    const noteId = JSON.parse(text(n)).noteId as string;
    createdActivities.push(noteId);
    const audits = await owner`select actor_type, entity_type from audit_logs where actor_id = ${rw.keyId} order by created_at`;
    expect(audits.map((a) => `${a.actor_type}:${a.entity_type}`)).toEqual(['api_key:tasks', 'api_key:activities']);
    const tasks = await rw.client.callTool({ name: 'list_my_tasks', arguments: {} });
    expect(text(tasks)).toContain('Call back about the 2 bhk');
  });
});
