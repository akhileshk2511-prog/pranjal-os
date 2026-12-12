// Lead sources, end to end through the Integrations Playground: a fake 99acres lead and a fake Meta lead are pushed
// to our own signed webhooks, land with the right source and sub-source, are routed, and show up on the pipeline
// board within 2 s and in /app/leads. Sending the same delivery again does not create a second lead.
// All samples use fake +91 90000 6XXXX numbers and example.com emails.
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

test.describe.configure({ mode: 'serial' });

const visible = (l: Locator) => l.filter({ visible: true });

async function openPlayground(page: Page) {
  await page.goto('/app/dev/playground');
  await expect(visible(page.getByRole('heading', { level: 1, name: 'Integrations Playground' }))).toBeVisible({ timeout: 30_000 });
}

async function openBoard(page: Page) {
  await page.goto('/app/pipeline');
  await expect(visible(page.getByTestId('pipeline-board'))).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    await visible(page.getByTestId('board-search')).fill('x');
    await visible(page.getByTestId('board-search')).fill('');
  }).toPass();
}

const newColumnFirstCard = (page: Page) => visible(page.getByTestId('stage-column-new')).getByTestId('lead-card').first();

/** Fire from the Playground; resolves with the newest result once it settles. */
async function fire(pg: Page, testId: string, status = 'processed') {
  await visible(pg.getByTestId(testId)).first().click();
  const result = visible(pg.getByTestId('playground-result')).first();
  await expect(result).toHaveAttribute('data-status', status, { timeout: 10_000 });
  await expect(result.getByTestId('result-lead-link')).toBeVisible({ timeout: 5_000 });
  const href = (await result.getByTestId('result-lead-link').getAttribute('href'))!;
  return { result, leadId: href.split('/').pop()!, code: (await result.getByTestId('result-lead-link').innerText()).trim() };
}

async function twoPages(browser: Browser) {
  const ctx = await browser.newContext();
  const board = await ctx.newPage();
  await login(board, DEMO_USERS.director);
  const pg = await ctx.newPage();
  return { ctx, board, pg };
}

test('a fake 99acres lead lands with the right source, routed, on the board within 2 s and in Leads; a repeat delivery adds nothing', async ({ browser }) => {
  const { ctx, board, pg } = await twoPages(browser);
  await openPlayground(pg);
  // Warm up the webhook route and capture path so the timed run measures ingest, not compilation.
  await fire(pg, 'fire-99acres');
  await openBoard(board);

  const before = await newColumnFirstCard(board).getAttribute('data-lead-id');
  const t0 = Date.now();
  await visible(pg.getByTestId('fire-99acres')).first().click();
  await expect(newColumnFirstCard(board)).not.toHaveAttribute('data-lead-id', before ?? '', { timeout: 2_000 });
  expect(Date.now() - t0).toBeLessThan(2_000);

  const result = visible(pg.getByTestId('playground-result')).first();
  await expect(result).toHaveAttribute('data-status', 'processed', { timeout: 5_000 });
  const href = (await result.getByTestId('result-lead-link').getAttribute('href'))!;
  const leadId = href.split('/').pop()!;
  const code = (await result.getByTestId('result-lead-link').innerText()).trim();
  await expect(newColumnFirstCard(board)).toHaveAttribute('data-lead-id', leadId);
  await expect(result.getByTestId('result-source')).toHaveText('99acres');
  await expect(result.getByTestId('result-owner')).not.toHaveText('');

  // Same delivery again: logged as a duplicate, points at the same lead, no new card.
  await result.getByTestId('fire-duplicate').click();
  const dup = visible(pg.getByTestId('playground-result')).first();
  await expect(dup).toHaveAttribute('data-status', 'duplicate', { timeout: 10_000 });
  await expect(dup.getByText('Duplicate delivery, no new lead')).toBeVisible();
  await expect(dup.getByTestId('result-lead-link')).toHaveAttribute('href', href, { timeout: 5_000 });
  await board.waitForTimeout(1_500);
  await expect(newColumnFirstCard(board)).toHaveAttribute('data-lead-id', leadId);
  await expect(visible(board.getByTestId('stage-column-new')).locator(`[data-lead-id="${leadId}"]`)).toHaveCount(1);

  await board.goto('/app/leads');
  const grid = board.getByRole('grid', { name: 'Leads' }).filter({ visible: true });
  await expect(grid.getByRole('row').filter({ hasText: code }).first()).toBeVisible({ timeout: 15_000 });

  // The webhook log shows the processed event and the duplicate.
  await board.goto('/app/settings/integrations');
  await visible(board.getByRole('tab', { name: 'Webhook logs' })).click();
  await expect(visible(board.getByTestId('webhook-log-row')).filter({ hasText: code }).first()).toBeVisible();
  await expect(visible(board.getByTestId('webhook-log-row')).filter({ hasText: 'duplicate' }).first()).toBeVisible();
  await ctx.close();
});

test('a fake Meta lead lands under Meta Lead Ads with the form as sub-source, on the board within 2 s and in Leads', async ({ browser }) => {
  const { ctx, board, pg } = await twoPages(browser);
  // Map the sample rent form (defaults: source meta_lead_ads, sub-source = form name, intent rent) so it lands on the rental board.
  await board.goto('/app/settings/integrations');
  await visible(board.getByRole('tab', { name: 'Meta forms' })).click();
  const form = visible(board.getByTestId('meta-form-mock_form_rent_2bhk'));
  await form.getByRole('button', { name: 'Save mapping' }).click();
  await expect(form.getByText('Mapped')).toBeVisible({ timeout: 10_000 });

  await openPlayground(pg);
  await fire(pg, 'fire-meta');
  await openBoard(board);
  const before = await newColumnFirstCard(board).getAttribute('data-lead-id');
  const t0 = Date.now();
  await visible(pg.getByTestId('fire-meta')).first().click();
  await expect(newColumnFirstCard(board)).not.toHaveAttribute('data-lead-id', before ?? '', { timeout: 2_000 });
  expect(Date.now() - t0).toBeLessThan(2_000);

  const result = visible(pg.getByTestId('playground-result')).first();
  await expect(result).toHaveAttribute('data-status', 'processed', { timeout: 5_000 });
  await expect(result.getByTestId('result-source')).toHaveText('meta_lead_ads');
  await expect(result.getByTestId('result-subsource')).toHaveText('Andheri West rentals: 2 BHK (sample)');
  const href = (await result.getByTestId('result-lead-link').getAttribute('href'))!;
  const code = (await result.getByTestId('result-lead-link').innerText()).trim();
  await expect(newColumnFirstCard(board)).toHaveAttribute('data-lead-id', href.split('/').pop()!);

  await result.getByTestId('fire-duplicate').click();
  await expect(visible(pg.getByTestId('playground-result')).first()).toHaveAttribute('data-status', 'duplicate', { timeout: 10_000 });

  await board.goto('/app/leads');
  const grid = board.getByRole('grid', { name: 'Leads' }).filter({ visible: true });
  await expect(grid.getByRole('row').filter({ hasText: code }).first()).toBeVisible({ timeout: 15_000 });
  await ctx.close();
});

test('webhooks reject a bad signature and agents cannot open the Playground', async ({ page, request }) => {
  const bad = await request.post('/api/webhooks/portals/housing', { data: { lead_id: 'x' }, headers: { 'x-housing-signature': 'sha256=00' } });
  expect(bad.status()).toBe(401);
  const meta = await request.post('/api/webhooks/meta', { data: { entry: [] }, headers: { 'x-hub-signature-256': 'sha256=00' } });
  expect(meta.status()).toBe(401);
  const unknown = await request.post('/api/webhooks/portals/not-a-portal', { data: {} });
  expect(unknown.status()).toBe(404);
  await login(page, DEMO_USERS.agent);
  await page.goto('/app/dev/playground');
  await expect(visible(page.getByTestId('no-access'))).toBeVisible({ timeout: 30_000 });
});
