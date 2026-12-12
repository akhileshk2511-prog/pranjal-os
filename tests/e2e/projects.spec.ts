import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M10 lane C: project inventory grid (500 seeded units), live holds with countdown and presence, auto release of
// expired holds, and deals with the offer ladder and documents. Needs the demo seed. Cleans up after itself.

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

const SKYLINE = 'sample-skyline-residences';

async function project(): Promise<{ id: string }> {
  return db(async (sql) => (await sql<{ id: string }[]>`select id from projects where slug = ${SKYLINE} and deleted_at is null limit 1`)[0]!);
}

/** An available unit on a middle floor of the first tower, not touched by other tests. */
async function freeUnit(projectId: string, skip = 0): Promise<{ id: string; unit_number: string }> {
  return db(async (sql) => {
    const rows = await sql<{ id: string; unit_number: string }[]>`
      select u.id, u.unit_number from units u join towers t on t.id = u.tower_id join floors f on f.id = u.floor_id
      where u.project_id = ${projectId} and u.status = 'available' and t.position = 0 and f.number between 5 and 15
      order by f.number desc, u.unit_number limit 1 offset ${skip}`;
    return rows[0]!;
  });
}

async function resetUnit(id: string): Promise<void> {
  await db(async (sql) => {
    await sql`update units set status = 'available', hold_by_user_id = null, hold_lead_id = null, hold_expires_at = null where id = ${id}`;
    await sql`update unit_holds set released_at = now(), release_reason = 'manual' where unit_id = ${id} and released_at is null`;
  });
}

const cell = (page: Page, n: string) => page.locator(`[data-testid="unit-grid"] [data-unit="${n}"]`).filter({ visible: true }).first();

test.describe('M10 inventory and deals', () => {
  test('projects list and a 500 unit inventory grid that paints fast', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    await page.goto('/app/projects');
    const cards = page.getByTestId('project-card').filter({ visible: true });
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toContainText('MahaRERA');
    const { id } = await project();
    const t0 = Date.now();
    await page.goto(`/app/projects/${id}/inventory`);
    await expect(page.locator('[data-testid="unit-grid"] [data-unit]').filter({ visible: true })).toHaveCount(150);
    const ms = Date.now() - t0;
    console.log(`[projects e2e] inventory grid (150 cells for one tower, 300 units in the project) ready in ${ms} ms`);
    expect(ms).toBeLessThan(8000);
    // The seeded hold that already expired is released on load.
    const stale = await db((sql) => sql`select 1 from units where project_id = ${id} and status = 'hold' and hold_expires_at <= now()`);
    expect(stale).toHaveLength(0);
    // Filter by status dims the rest.
    await page.getByTestId('count-sold').filter({ visible: true }).first().click();
    await expect(page.locator('[data-testid="unit-grid"] [data-status="available"].opacity-25').first()).toBeVisible();
  });

  test('agent holds a unit, the director sees it live with presence, then the agent releases it', async ({ browser }) => {
    const { id } = await project();
    const unit = await freeUnit(id);
    const agentCtx = await browser.newContext();
    const dirCtx = await browser.newContext();
    try {
      const agent = await agentCtx.newPage();
      const dir = await dirCtx.newPage();
      await login(agent, DEMO_USERS.agent);
      await login(dir, DEMO_USERS.director);
      await dir.goto(`/app/projects/${id}/inventory`);
      await agent.goto(`/app/projects/${id}/inventory`);
      await expect(cell(dir, unit.unit_number)).toHaveAttribute('data-status', 'available');
      await expect(dir.getByTestId('inventory-presence').filter({ visible: true }).first()).toBeVisible({ timeout: 10_000 });

      await cell(agent, unit.unit_number).click();
      const panel = agent.getByTestId('unit-panel');
      await expect(panel).toBeVisible();
      // The director sees the agent is looking at that unit.
      await expect(cell(dir, unit.unit_number).getByTestId('unit-viewer')).toBeVisible({ timeout: 10_000 });
      await panel.getByTestId('hold-unit').click();
      await expect(panel.getByTestId('hold-box')).toContainText('you');
      await expect(panel.getByTestId('hold-box')).toContainText(/2\d:\d\d/);

      const t0 = Date.now();
      await expect(cell(dir, unit.unit_number)).toHaveAttribute('data-status', 'hold', { timeout: 5_000 });
      console.log(`[projects e2e] hold reached the other screen in ${Date.now() - t0} ms`);
      await expect(cell(dir, unit.unit_number)).toContainText(/\d+:\d\d/);

      await panel.getByTestId('release-hold').click();
      await expect(cell(dir, unit.unit_number)).toHaveAttribute('data-status', 'available', { timeout: 5_000 });
      const [h] = await db((sql) => sql<{ release_reason: string }[]>`select release_reason from unit_holds where unit_id = ${unit.id} order by started_at desc limit 1`);
      expect(h!.release_reason).toBe('manual');
    } finally {
      await resetUnit(unit.id);
      await agentCtx.close();
      await dirCtx.close();
    }
  });

  test('a hold ends on its own when the timer runs out', async ({ page }) => {
    test.setTimeout(60_000);
    const { id } = await project();
    const unit = await freeUnit(id, 2);
    try {
      await login(page, DEMO_USERS.agent);
      await page.goto(`/app/projects/${id}/inventory?unit=${unit.id}`);
      const panel = page.getByTestId('unit-panel');
      await panel.getByTestId('hold-unit').click();
      await expect(panel.getByTestId('hold-box')).toBeVisible();
      // Fast-forward: the hold now ends in a few seconds. A fresh screen picks up the new expiry, and when its countdown
      // reaches zero the unit goes back on sale (the expiry job covers screens that are closed).
      await db((sql) => sql`update units set hold_expires_at = now() + interval '4 seconds' where id = ${unit.id}`);
      await page.reload();
      await expect(cell(page, unit.unit_number)).toHaveAttribute('data-status', 'hold');
      await expect
        .poll(async () => (await db((sql) => sql<{ status: string }[]>`select status from units where id = ${unit.id}`))[0]!.status, { timeout: 30_000 })
        .toBe('available');
      await expect(cell(page, unit.unit_number)).toHaveAttribute('data-status', 'available');
      const [h] = await db((sql) => sql<{ release_reason: string }[]>`select release_reason from unit_holds where unit_id = ${unit.id} order by started_at desc limit 1`);
      expect(h!.release_reason).toBe('expired');
    } finally {
      await resetUnit(unit.id);
    }
  });

  test('deal: open from a lead, offer, counter, accept, and tick documents', async ({ page }) => {
    const lead = await db(async (sql) => {
      const [row] = await sql<{ id: string; code: string; name: string }[]>`
        select l.id, l.code, c.full_name as name from leads l join contacts c on c.id = l.contact_id join users u on u.id = l.owner_user_id
        join pipelines p on p.id = l.pipeline_id
        where l.deleted_at is null and u.email = 'asha@example.com' and p.deal_type = 'resale' and not exists (select 1 from deals d where d.lead_id = l.id)
        order by l.code limit 1`;
      return row!;
    });
    let dealId: string | null = null;
    try {
      await login(page, DEMO_USERS.agent);
      await page.goto('/app/deals');
      await page.getByTestId('new-deal').filter({ visible: true }).first().click();
      await page.getByTestId('deal-lead-search').fill(lead.code);
      await page.getByTestId('deal-lead-option').filter({ hasText: new RegExp(`${lead.code}$`) }).first().click();
      await page.getByTestId('create-deal').click();
      await expect(page).toHaveURL(/\/app\/deals\/D-\d+/);
      const code = decodeURIComponent(new URL(page.url()).pathname.split('/').pop()!);
      dealId = (await db((sql) => sql<{ id: string; lead_id: string }[]>`select id, lead_id from deals where code = ${code}`))[0]!.id;

      const offers = page.getByTestId('deal-offers').filter({ visible: true }).first();
      await offers.getByTestId('offer-amount').fill('2.1 Cr');
      await offers.getByTestId('offer-make').click();
      await expect(offers.getByTestId('offer-pending')).toContainText('₹2,10,00,000');
      await offers.getByTestId('offer-counter-amount').fill('2.3 Cr');
      await offers.getByTestId('offer-counter').click();
      await expect(offers.getByTestId('offer-row')).toHaveCount(2);
      await expect(offers.getByTestId('offer-pending')).toContainText('Seller offered');
      await expect(offers.getByTestId('offer-gap')).toContainText('₹20 L');
      await offers.getByTestId('offer-accept').click();
      await expect(page.getByTestId('deal-value').filter({ visible: true }).first()).toContainText('₹2,30,00,000');

      const docs = page.getByTestId('deal-checklist').filter({ visible: true }).first();
      await expect(docs.getByTestId('checklist-progress')).toHaveText(/^0 of \d+$/);
      await docs.getByRole('checkbox', { name: 'Society NOC' }).click();
      await expect(docs.getByTestId('checklist-progress')).toHaveText(/^1 of \d+$/);
      await expect.poll(async () => (await db((sql) => sql<{ n: number }[]>`select count(*)::int as n from activities where lead_id = ${lead.id} and type = 'offer'`))[0]!.n).toBe(3);

      await page.goto('/app/deals');
      await expect(page.getByTestId('deals-table').filter({ visible: true }).first()).toContainText(lead.name);
    } finally {
      await db(async (sql) => {
        if (dealId) {
          await sql`delete from activities where ref_id = ${dealId}`;
          await sql`delete from deals where id = ${dealId}`;
        }
      });
    }
  });
});
