import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M11 lane A: a director builds a segment with a live count, then an automation on the canvas (palette, no dragging),
// switches it on, starts it for one lead and sees every step in the run history. Agents cannot open automations.
// Needs the demo seed and a running worker. Cleans up after itself.

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

const stamp = Date.now();
const SEGMENT = `E2E renters ${stamp}`;
const WORKFLOW = `E2E follow up ${stamp}`;
let leadId = '';

test.afterAll(async () => {
  await db(async (sql) => {
    await sql`delete from activities where ref_table = 'workflow_runs' and ref_id in (select r.id from workflow_runs r join workflows w on w.id = r.workflow_id where w.name = ${WORKFLOW})`;
    await sql`delete from tasks where source = 'workflow' and description like ${`%${WORKFLOW}%`}`;
    await sql`delete from workflows where name = ${WORKFLOW}`;
    await sql`delete from segments where name = ${SEGMENT}`;
    if (leadId) await sql`update leads set temperature = 'warm' where id = ${leadId}`;
  });
});

test('director builds a segment with a live count and it appears as a broadcast audience', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  const expected = await db(async (sql) => (await sql<{ n: number }[]>`select count(distinct contact_id)::int as n from leads where deleted_at is null and intent = 'rent'`)[0]!.n);
  await page.goto('/app/segments/new');
  const count = page.getByTestId('segment-count').filter({ visible: true });
  await expect(count).not.toContainText('...');
  await page.getByLabel('Name').fill(SEGMENT);
  await page.getByTestId('add-rule-field').filter({ visible: true }).selectOption('intent');
  await page.getByTestId('add-rule').filter({ visible: true }).click();
  const rule = page.getByTestId('segment-rule').filter({ visible: true }).first();
  await rule.getByLabel('Buy').uncheck();
  await rule.getByLabel('Rent', { exact: true }).check();
  await expect(count).toContainText(expected.toLocaleString('en-IN'));
  await page.getByTestId('save-segment').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/app\/segments\/[0-9a-f-]{36}$/);
  await page.goto('/app/segments');
  const row = page.getByTestId('segment-row').filter({ visible: true }).filter({ hasText: SEGMENT });
  await expect(row).toContainText('Intent is Rent');
  await expect(row).toContainText(expected.toLocaleString('en-IN'));

  await page.goto('/app/broadcasts/new');
  await page.getByRole('radio', { name: 'Segment' }).filter({ visible: true }).click();
  await page.getByLabel('Segment').filter({ visible: true }).selectOption({ label: `${SEGMENT} (${expected})` });
  await expect(page.getByTestId('audience-count').filter({ visible: true })).toContainText(String(expected));
});

test('director builds an automation on the canvas, switches it on and runs it for a lead', async ({ page }) => {
  test.setTimeout(60_000);
  const lead = await db(async (sql) => {
    const [l] = await sql<{ id: string; code: string }[]>`
      select l.id, l.code from leads l where l.deleted_at is null and l.status = 'new' and l.owner_user_id is not null
        and not exists (select 1 from workflow_runs r where r.subject_id = l.id and r.status in ('running','waiting'))
      order by l.code desc limit 1`;
    return l!;
  });
  leadId = lead.id;
  await login(page, DEMO_USERS.director);
  await page.goto('/app/automations');
  await expect(page.getByTestId('workflow-row').filter({ visible: true }).filter({ hasText: 'Welcome new enquiries' })).toBeVisible();
  await page.getByTestId('new-automation').filter({ visible: true }).click();
  await page.getByLabel('Name').fill(WORKFLOW);
  await page.getByLabel('Starts when').selectOption('manual');
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Create and open' }).click();
  await expect(page).toHaveURL(/\/app\/automations\/[0-9a-f-]{36}$/);
  const canvas = page.getByTestId('wf-canvas').filter({ visible: true });
  await expect(canvas.getByTestId('wf-node')).toHaveCount(1);
  console.log(`[automations e2e] create to canvas painted: ${Date.now() - t0} ms`);

  // Trigger is selected: add a template step (auto-send is off, so it becomes a task), a condition, then a field update.
  await page.getByTestId('add-action').filter({ visible: true }).click();
  await page.getByLabel('Approved template').selectOption({ label: 'inbox_follow_up' });
  await page.getByTestId('add-condition').filter({ visible: true }).click();
  await expect(page.getByLabel('Check')).toHaveValue('lead.status');
  await page.getByTestId('add-action').filter({ visible: true }).click(); // links to the Yes side
  await page.getByLabel('Do this').selectOption('update_field');
  await page.getByLabel('New value').selectOption('hot');
  await expect(canvas.getByTestId('wf-node')).toHaveCount(4);
  await expect(page.getByTestId('wf-issues')).toHaveCount(0);
  const steps = page.getByTestId('wf-step-list').filter({ visible: true });
  await expect(steps).toContainText('Send inbox_follow_up on WhatsApp');
  await expect(steps).toContainText('Lead status is new');
  await expect(steps).toContainText('Set temperature to hot');

  await page.getByTestId('wf-activate').filter({ visible: true }).click();
  await expect(page.getByTestId('wf-status').filter({ visible: true })).toHaveText('On');

  await page.getByLabel('Lead code').fill(lead.code);
  await page.getByTestId('run-lead').filter({ visible: true }).click();
  const run = page.getByTestId('run-row').filter({ visible: true }).first();
  await expect(run).toHaveAttribute('data-status', 'completed', { timeout: 20_000 });
  await expect(run).toContainText('task created for the owner to send');
  await expect(run).toContainText('answer: Yes');
  await expect(run).toContainText('Set temperature to hot: set to hot');

  const after = await db(async (sql) => (await sql<{ t: string }[]>`select temperature::text as t from leads where id = ${lead.id}`)[0]!.t);
  expect(after).toBe('hot');

  // The run is in the history, searchable by lead code.
  await page.goto(`/app/automations/history?q=${lead.code}`);
  await expect(page.getByTestId('run-row').filter({ visible: true }).filter({ hasText: WORKFLOW })).toBeVisible();
});

test('agents cannot open automations or segments', async ({ page }) => {
  await login(page, DEMO_USERS.agent);
  await page.goto('/app/automations');
  await expect(page.getByTestId('no-access').filter({ visible: true })).toBeVisible();
  await page.goto('/app/segments');
  await expect(page.getByTestId('no-access').filter({ visible: true })).toBeVisible();
});
