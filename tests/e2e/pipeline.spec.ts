// Pipeline board, live: an agent drags a lead and the director sees the move and a toast within 2 s;
// a website enquiry (dev capture route, fake +91 90000 6XXXX number) lands at the top of New within 2 s;
// Lost needs a reason. Uses the Rental pipeline (the default board).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

test.describe.configure({ mode: 'serial' });

const visible = (l: Locator) => l.filter({ visible: true });
const column = (page: Page, key: string) => visible(page.getByTestId(`stage-column-${key}`));

async function openBoard(page: Page) {
  await page.goto('/app/pipeline');
  await expect(visible(page.getByTestId('pipeline-board'))).toBeVisible({ timeout: 30_000 });
  // Wait for hydration: the search box only reacts once React is attached.
  await expect(async () => {
    await visible(page.getByTestId('board-search')).fill('x');
    await visible(page.getByTestId('board-search')).fill('');
  }).toPass();
}

/** Pointer drag that dnd-kit's PointerSensor understands (needs real moves past the 6 px threshold). */
async function drag(page: Page, from: Locator, to: Locator) {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  // Grab the lower row of the card: the name is a link and does not start a drag.
  const y = a.y + a.height - 12;
  await page.mouse.move(a.x + a.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, y + 10, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + 80, { steps: 12 });
  await expect(to.getByTestId('drop-preview')).toBeVisible();
  await page.mouse.up();
}

/** First card the agent can move to a stage with no required fields, and that stage. */
async function pickMovable(page: Page): Promise<{ card: Locator; name: string; target: string }> {
  for (const [fromKey, target] of [['new', 'contacted'], ['contacted', 'visit_done'], ['visit_done', 'contacted']] as const) {
    const cards = column(page, fromKey).getByTestId('lead-card');
    if (await cards.count()) {
      const card = cards.first();
      return { card, name: (await card.getAttribute('data-lead-name'))!, target };
    }
  }
  throw new Error('The agent has no lead in New, Contacted or Site visit done');
}

test('agent drags a lead; the director sees the move and a toast in under 2 s', async ({ browser }) => {
  test.setTimeout(90_000);
  const directorCtx = await browser.newContext();
  const agentCtx = await browser.newContext();
  const director = await directorCtx.newPage();
  const agent = await agentCtx.newPage();
  await login(director, DEMO_USERS.director);
  await login(agent, DEMO_USERS.agent);
  await openBoard(director);
  await openBoard(agent);

  const { card, name, target } = await pickMovable(agent);
  const id = (await card.getAttribute('data-lead-id'))!;
  // Presence: the director sees the agent on the board.
  await expect(visible(director.getByTestId('board-presence'))).toBeVisible({ timeout: 5_000 });

  await drag(agent, card, column(agent, target));
  const t0 = Date.now();
  await expect(column(agent, target).locator(`[data-lead-id="${id}"]`)).toBeVisible({ timeout: 1_000 });
  await expect(column(director, target).locator(`[data-lead-id="${id}"]`)).toBeVisible({ timeout: 2_000 });
  await expect(director.getByText(new RegExp(`moved ${name} to`))).toBeVisible({ timeout: 2_000 - Math.min(1_900, Date.now() - t0) });
  expect(Date.now() - t0).toBeLessThan(2_000);

  await directorCtx.close();
  await agentCtx.close();
});

test('a website enquiry appears at the top of New within 2 s', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await openBoard(page);
  const name = `Board Visitor ${String(Date.now()).slice(-5)}`;
  const phone = `+91 90000 6${String(Date.now()).slice(-4)}`;
  // Compile the dev route first (an invalid body creates nothing), so the timing measures capture to board.
  await page.request.post('/api/dev/lead', { data: {} });
  const t0 = Date.now();
  const res = await page.request.post('/api/dev/lead', { data: { name, phone, intent: 'rent' } });
  expect(res.ok()).toBeTruthy();
  const first = column(page, 'new').getByTestId('lead-card').first();
  await expect(first).toHaveAttribute('data-lead-name', name, { timeout: 2_000 });
  expect(Date.now() - t0).toBeLessThan(2_000);
});

test('moving a lead to Lost asks for a reason', async ({ page }) => {
  // Wide enough that New and Lost are both on screen (no auto-scroll during the drag).
  await page.setViewportSize({ width: 3600, height: 900 });
  await login(page, DEMO_USERS.agent);
  await openBoard(page);
  const { card } = await pickMovable(page);
  const id = (await card.getAttribute('data-lead-id'))!;
  await drag(page, card, column(page, 'lost'));
  const dialog = visible(page.getByTestId('stage-move-dialog'));
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('stage-move-confirm').click();
  await expect(dialog.getByText('Pick a reason')).toBeVisible();
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('lost-reason-select').selectOption({ index: 1 });
  await dialog.getByTestId('stage-move-confirm').click();
  await expect(column(page, 'lost').locator(`[data-lead-id="${id}"]`)).toBeVisible({ timeout: 2_000 });
  // Undo puts it back so the demo data stays as it was.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(column(page, 'lost').locator(`[data-lead-id="${id}"]`)).toHaveCount(0, { timeout: 3_000 });
});

test('director saves a pipeline from Settings, Pipelines', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await page.goto('/app/settings/pipelines');
  const editor = visible(page.getByTestId('pipeline-editor'));
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await expect(editor.getByTestId('stage-row')).toHaveCount(10);
  await expect(async () => {
    await editor.getByTestId('save-pipeline').click();
    await expect(page.getByText('Rental saved')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
});
