// M15 lane B: plain-language Ask page (search and reports), data quality, morning briefing on My day, and the MCP
// endpoint over HTTP with an API key. Offline AI only; fake data only.
import { createHash, randomBytes } from 'node:crypto';
import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

test.describe.configure({ mode: 'serial' });

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

const v = <T extends import('@playwright/test').Locator>(l: T) => l.filter({ visible: true }).first();
const keyIds: string[] = [];

test.afterAll(async () => {
  await db(async (sql) => {
    if (keyIds.length) {
      await sql`delete from tasks where source = 'mcp' and title like 'E2E MCP%'`;
      await sql`delete from api_keys where id = any(${keyIds}::uuid[])`;
    }
  });
});

test('Ask: a plain-language search shows what it understood and the listings', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  const t0 = Date.now();
  await page.goto('/app/ask?q=' + encodeURIComponent('2 bhk on rent under 1.5 lakh'));
  const chips = v(page.getByTestId('ask-chips'));
  await expect(chips).toContainText('For rent');
  await expect(chips).toContainText('2 BHK');
  await expect(chips).toContainText('Offline AI (test mode)');
  await expect(v(page.getByTestId('ask-listings')).locator('li').first()).toBeVisible();
  console.log(`[ask e2e] search to results: ${Date.now() - t0} ms`);

  // The box works as a plain form, then a numbers question becomes a report.
  const input = v(page.getByTestId('ask-input'));
  await input.fill('leads by source in the last 90 days');
  await input.press('Enter');
  await expect(page).toHaveURL(/q=leads\+by\+source/);
  const report = v(page.getByTestId('ask-report'));
  await expect(report).toContainText('Leads by source');
  await expect(report.locator('table tbody tr').first()).toBeVisible();
});

test('Ask: an agent searching leads sees only their own and no contact details', async ({ page }) => {
  await login(page, DEMO_USERS.agent);
  await page.goto('/app/ask?q=' + encodeURIComponent('my open leads'));
  const list = v(page.getByTestId('ask-leads'));
  await expect(list).toBeVisible();
  await expect(v(page.getByTestId('ask-chips'))).toContainText('Mine only');
  await expect(list).not.toContainText('@example.com');
  await expect(list).not.toContainText('+91');
});

test('My day briefing and the data-quality list', async ({ page }) => {
  await login(page, DEMO_USERS.agent);
  await db((sql) => sql`delete from ai_outputs where kind = 'daily_briefing' and created_by = (select id from users where email = ${DEMO_USERS.agent})`);
  await page.goto('/app');
  const card = v(page.getByTestId('briefing-card'));
  await expect(card).toBeVisible();
  await expect(async () => {
    await v(page.getByTestId('briefing-make')).click();
    await expect(v(page.getByTestId('briefing-focus'))).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await expect(card).toContainText('Asha');

  await page.goto('/app/data-quality');
  await expect(v(page.getByTestId('dq-total'))).toBeVisible();
});

test('MCP over HTTP: list tools, search, and a scoped, audited write', async ({ request }) => {
  const prefix = randomBytes(8).toString('hex').slice(0, 10).replace(/[^A-Za-z0-9]/g, 'a');
  const secret = randomBytes(24).toString('hex').slice(0, 32);
  const key = `pos_${prefix}_${secret}`;
  const keyId = await db(async (sql) => {
    const [u] = await sql`select id, organisation_id from users where email = ${DEMO_USERS.agent}`;
    const [k] = await sql`insert into api_keys (organisation_id, name, prefix, key_hash, scopes, created_by) values (${u!.organisation_id}, 'E2E MCP', ${prefix}, ${createHash('sha256').update(secret).digest('hex')}, ${['leads:read', 'leads:write', 'listings:read']}, ${u!.id}) returning id`;
    return k!.id as string;
  });
  keyIds.push(keyId);
  const headers = { Authorization: `Bearer ${key}`, Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' };
  const rpc = async (id: number, method: string, params: Record<string, unknown> = {}) => {
    const r = await request.post('/api/mcp', { headers, data: { jsonrpc: '2.0', id, method, params } });
    expect(r.status(), await r.text()).toBe(200);
    return (await r.json()) as { result: Record<string, unknown> };
  };

  const unauth = await request.post('/api/mcp', { data: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  expect(unauth.status()).toBe(401);

  const init = await rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } });
  expect((init.result.serverInfo as { name: string }).name).toBe('pranjal-os');
  const list = await rpc(2, 'tools/list');
  expect((list.result.tools as { name: string }[]).map((t) => t.name)).toContain('search_listings');

  const search = await rpc(3, 'tools/call', { name: 'search_listings', arguments: { query: '3 bhk for sale' } });
  const sc = search.result.structuredContent as { listings: unknown[] };
  expect(sc.listings.length).toBeGreaterThan(0);

  const task = await rpc(4, 'tools/call', { name: 'create_task', arguments: { title: 'E2E MCP call the owner back' } });
  expect(task.result.isError).toBeFalsy();
  const audited = await db((sql) => sql`select entity_type, actor_type from audit_logs where actor_id = ${keyId}`);
  expect(audited).toEqual([{ entity_type: 'tasks', actor_type: 'api_key' }]);
});
