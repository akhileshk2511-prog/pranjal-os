// Lane C4: routing rule builder and simulator, a website enquiry routed to Asha with a live toast, and the tasks page.
// Creates its own rule, lead (fake +91 90000 7XXXX number) and tasks, and removes them afterwards.
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const RULE = `E2E Lokhandwala website ${Date.now().toString().slice(-5)}`;
const phone = `90000${7}${String(Date.now()).slice(-4)}`;
const TASK_PREFIX = 'E2E task';

async function cleanup() {
  const rules = await sql<{ id: string }[]>`select id from routing_rules where name = ${RULE}`;
  for (const r of rules) {
    await sql`update assignment_log set rule_id = null where rule_id = ${r.id}`;
    await sql`delete from routing_state where rule_id = ${r.id}`;
    await sql`delete from routing_rules where id = ${r.id}`;
  }
  const leads = await sql<{ id: string }[]>`select l.id from leads l join contacts c on c.id = l.contact_id where c.phone_normalized = ${phone}`;
  for (const l of leads) {
    await sql`delete from activities where lead_id = ${l.id}`;
    await sql`delete from assignment_log where lead_id = ${l.id}`;
    await sql`delete from utm_touches where lead_id = ${l.id}`;
    await sql`delete from lead_enquiries where lead_id = ${l.id}`;
    await sql`delete from tasks where lead_id = ${l.id}`;
    await sql`delete from leads where id = ${l.id}`;
  }
  await sql`update contacts set deleted_at = now() where phone_normalized = ${phone}`;
  await sql`delete from reminders where entity_type = 'task' and entity_id in (select id from tasks where title like ${TASK_PREFIX + '%'})`;
  await sql`delete from tasks where title like ${TASK_PREFIX + '%'}`;
}

test.beforeAll(cleanup);
test.afterAll(async () => {
  await cleanup();
  await sql.end();
});

const visible = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });

test.describe.serial('routing', () => {
  test('director builds "website + Lokhandwala to Asha" and the simulator shows the match', async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, DEMO_USERS.director);
    await page.goto('/app/settings/routing');
    await page.getByRole('button', { name: 'New rule' }).filter({ visible: true }).click();

    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Rule name').fill(RULE);
    await sheet.getByTestId('token-source').click();
    await page.locator('#t-sources').getByText('Website', { exact: true }).click();
    await page.keyboard.press('Escape');
    await sheet.getByTestId('token-locality').click();
    await page.locator('#t-mm').getByText('Lokhandwala', { exact: true }).click();
    await page.keyboard.press('Escape');
    await sheet.getByTestId('token-target').click();
    await page.getByLabel('Person', { exact: true }).selectOption({ label: 'Asha Testagent' });
    await page.keyboard.press('Escape');
    await expect(sheet.getByTestId('rule-sentence')).toContainText('Website');
    await expect(sheet.getByTestId('rule-sentence')).toContainText('Lokhandwala');
    await expect(sheet.getByTestId('rule-sentence')).toContainText('Asha Testagent');
    await sheet.getByRole('button', { name: 'Save rule' }).click();

    const card = page.locator(`[data-testid="rule-card"][data-rule-name="${RULE}"]`).filter({ visible: true });
    await expect(card).toContainText('When a lead comes from Website in Lokhandwala, assign to Asha Testagent.', { timeout: 15_000 });
    await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Rule created' }).first()).toBeAttached();

    const sim = visible(page, 'simulator');
    await sim.getByLabel('Source').selectOption({ label: 'Website' });
    await sim.getByLabel('Locality').selectOption({ label: 'Lokhandwala' });
    // The save toast sits over the bottom right corner; submit with the keyboard.
    await sim.getByRole('button', { name: 'Test', exact: true }).press('Enter');
    await expect(sim.getByTestId('simulator-assignee')).toHaveText('Asha Testagent');
    await expect(sim.getByTestId('simulator-result')).toContainText(`Matched rule: ${RULE}`);
  });

  test('a website enquiry on a Lokhandwala listing goes to Asha within seconds, with a toast', async ({ page, browser, request }) => {
    test.setTimeout(120_000);
    const [listing] = await sql<{ code: string }[]>`
      select l.code from listings l join micro_markets mm on mm.id = l.micro_market_id
      join organisations o on o.id = l.organisation_id and o.slug = 'pranjal-properties'
      where l.is_published and l.deleted_at is null and l.status = 'available' and mm.slug = 'lokhandwala'
      order by l.code limit 1`;
    expect(listing, 'a published Lokhandwala listing').toBeTruthy();

    // Asha is signed in with her realtime stream open before the enquiry arrives.
    const streamOpen = page.waitForResponse((r) => r.url().includes('/api/realtime') && r.status() === 200, { timeout: 20_000 });
    await login(page, DEMO_USERS.agent);
    await streamOpen;

    const res = await request.get(`/property/x/y/old-${listing!.code.toLowerCase()}`, { maxRedirects: 0 });
    const canonical = new URL(res.headers()['location']!, 'http://x').pathname;
    const visitor = await browser.newPage();
    await visitor.goto(canonical);
    const form = visitor.locator('#visit form');
    await form.getByText('Ask a question', { exact: true }).click();
    await form.getByLabel('Name').fill('E2E Routing Visitor');
    await form.getByLabel('Mobile number').fill(phone);
    await form.getByLabel(/I agree that Pranjal Properties/).check();
    const sentAt = Date.now();
    await form.getByRole('button', { name: 'Send enquiry' }).click();
    await expect(visitor.getByTestId('enquiry-success')).toBeVisible({ timeout: 15_000 });
    await visitor.close();

    await expect(page.getByText('New lead from Website assigned to you').filter({ visible: true }).first()).toBeVisible({ timeout: 10_000 });
    const toastMs = Date.now() - sentAt;

    const [lead] = await sql<{ id: string; owner: string; latency: number; rule: string | null; sla: Date | null }[]>`
      select l.id, u.email as owner, a.latency_ms as latency, r.name as rule, l.sla_due_at as sla
      from leads l join contacts c on c.id = l.contact_id
      join users u on u.id = l.owner_user_id
      join assignment_log a on a.lead_id = l.id
      left join routing_rules r on r.id = a.rule_id
      where c.phone_normalized = ${phone} and l.deleted_at is null`;
    expect(lead?.owner).toBe(DEMO_USERS.agent);
    expect(lead?.rule).toBe(RULE);
    expect(lead?.sla).toBeTruthy();
    const [act] = await sql<{ title: string; ms: number }[]>`
      select title, (meta->>'ms')::int as ms from activities where lead_id = ${lead!.id} and type = 'assignment'`;
    expect(act?.title).toBe('Assigned to Asha Testagent');
    expect(act!.ms).toBeLessThan(50);
    console.log(`[routing] decision ${act!.ms} ms, capture to assignment ${lead!.latency} ms, enquiry to toast ${toastMs} ms`);
    expect(toastMs).toBeLessThan(10_000);
  });

  test('tasks page shows overdue in red, and completing with undo works', async ({ page }) => {
    test.setTimeout(60_000);
    const [asha] = await sql<{ id: string; org: string }[]>`select id, organisation_id as org from users where email = ${DEMO_USERS.agent}`;
    const overdueTitle = `${TASK_PREFIX} overdue callback`;
    await sql`insert into tasks (organisation_id, type, title, assignee_id, due_at, priority, status, source)
      values (${asha!.org}, 'callback', ${overdueTitle}, ${asha!.id}, now() - interval '2 hours', 'normal', 'open', 'manual'),
             (${asha!.org}, 'meeting', ${`${TASK_PREFIX} later`}, ${asha!.id}, now() + interval '3 days', 'normal', 'open', 'manual')`;

    await login(page, DEMO_USERS.agent);
    await page.goto('/app/tasks');
    const overdueGroup = visible(page, 'task-group-overdue');
    await expect(overdueGroup.getByRole('heading')).toHaveClass(/text-danger-text/);
    const row = overdueGroup.locator('[data-testid="task-row"]').filter({ hasText: overdueTitle });
    await expect(row).toHaveAttribute('data-overdue', 'true');
    await expect(row.getByText(overdueTitle)).toHaveClass(/text-danger-text/);
    await expect(visible(page, 'task-group-upcoming')).toContainText(`${TASK_PREFIX} later`);

    // Completing moves the row to Done straight away (optimistic), so click rather than check().
    await row.getByRole('checkbox', { name: `Complete ${overdueTitle}` }).click();
    await expect(visible(page, 'task-group-done').locator('[data-testid="task-row"]').filter({ hasText: overdueTitle })).toHaveAttribute('data-done', 'true');
    await expect(page.locator('[data-sonner-toast]').filter({ hasText: `Done: ${overdueTitle}` }).first()).toBeVisible();
    await expect.poll(async () => (await sql<{ status: string }[]>`select status from tasks where title = ${overdueTitle}`)[0]?.status).toBe('done');

    await page.locator('[data-sonner-toast]').filter({ hasText: `Done: ${overdueTitle}` }).first().getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await sql<{ status: string }[]>`select status from tasks where title = ${overdueTitle}`)[0]?.status).toBe('open');
    await expect(visible(page, 'task-group-overdue').locator('[data-testid="task-row"]').filter({ hasText: overdueTitle })).toBeVisible();
  });
});
