import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { DEMO_USERS, login } from './fixtures';

test.describe.configure({ mode: 'serial' });

let listingId = '';

/** Three distinct synthetic photos (no real property images in tests). */
async function photos(): Promise<{ name: string; mimeType: string; buffer: Buffer }[]> {
  const colours = [
    { r: 196, g: 30, b: 58 },
    { r: 27, g: 77, b: 145 },
    { r: 46, g: 125, b: 50 },
  ];
  return Promise.all(
    colours.map(async (background, i) => ({
      name: `room-${i + 1}.jpg`,
      mimeType: 'image/jpeg',
      buffer: await sharp({ create: { width: 1600, height: 1200, channels: 3, background } }).jpeg({ quality: 80 }).toBuffer(),
    })),
  );
}

async function mediaIds(page: Page): Promise<string[]> {
  return page.getByTestId('photo-item').filter({ visible: true }).evaluateAll((els) => els.map((e) => e.getAttribute('data-media-id') ?? ''));
}

test('agent creates a rent listing with 3 photos, reorders, sets the cover and publishes in well under 2 minutes', async ({ page }) => {
  test.setTimeout(120_000);
  const files = await photos();
  await login(page, DEMO_USERS.agent);

  const started = Date.now();
  await page.goto('/app/listings/new');
  const form = page.getByRole('form', { name: 'New listing' });
  await expect(form).toBeVisible({ timeout: 30_000 });

  // Basics: rent is the default purpose and Flat the default type; pick them anyway (retry until hydrated).
  const rent = page.getByRole('radiogroup', { name: 'Purpose' }).getByRole('radio', { name: 'Rent' });
  await expect(async () => {
    await rent.click();
    await expect(rent).toHaveAttribute('aria-checked', 'true', { timeout: 1000 });
  }).toPass();
  await page.getByRole('radiogroup', { name: 'Property type' }).getByRole('radio', { name: 'Flat' }).click();
  await page.locator('#f-microMarketId').selectOption({ index: 1 });
  await page.getByRole('radiogroup', { name: 'BHK' }).getByRole('radio', { name: '2', exact: true }).click();
  await page.locator('#f-carpetSqft').fill('650');
  await expect(page.locator('#f-builtUpSqft')).toHaveValue('780');
  await page.locator('#f-rentPaiseMonthly').fill('85k');
  await page.locator('#f-rentPaiseMonthly').blur();
  await expect(page.getByTestId('form-title')).toContainText('2 BHK Flat for Rent');

  // Photos: dropping files creates the draft first, then uploads.
  await page.getByTestId('photo-input').setInputFiles(files);
  await expect(page).toHaveURL(/\/app\/listings\/[0-9a-f-]{36}/, { timeout: 20_000 });
  listingId = /\/app\/listings\/([0-9a-f-]{36})/.exec(page.url())![1]!;
  await expect(page.getByTestId('photo-item').filter({ visible: true })).toHaveCount(3, { timeout: 30_000 });

  // First upload becomes the cover automatically.
  await expect(page.getByTestId('photo-item').filter({ visible: true }).first()).toHaveAttribute('data-cover', 'true');

  // Reorder with the keyboard: move the third photo to the front.
  const before = await mediaIds(page);
  const third = page.getByTestId('photo-handle').filter({ visible: true }).nth(2);
  await third.focus();
  // dnd-kit's keyboard sensor needs a frame between steps; a production build is fast enough to outrun it.
  for (const key of ['Space', 'ArrowLeft', 'ArrowLeft', 'Space']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
  }
  await expect.poll(() => mediaIds(page)).toEqual([before[2], before[0], before[1]]);

  // Make the (new) second photo the cover.
  await page.getByTestId('photo-item').filter({ visible: true }).nth(1).getByTestId('make-cover').click();
  await expect(page.getByTestId('photo-item').filter({ visible: true }).nth(1)).toHaveAttribute('data-cover', 'true');
  await expect(page.locator('[data-testid="photo-item"][data-cover="true"]')).toHaveCount(1);

  // Go live.
  await page.getByTestId('go-live').click();
  await expect(page.getByText('Live on the website').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('publish-switch').filter({ visible: true })).toHaveAttribute('data-state', 'checked');

  const elapsed = Date.now() - started;
  test.info().annotations.push({ type: 'flow-ms', description: String(elapsed) });
  expect(elapsed).toBeLessThan(90_000);

  // The order and cover survived a reload.
  const order = await mediaIds(page);
  await page.reload();
  await expect(page.getByTestId('photo-item').filter({ visible: true })).toHaveCount(3, { timeout: 20_000 });
  expect(await mediaIds(page)).toEqual(order);
  await expect(page.getByTestId('photo-item').filter({ visible: true }).nth(1)).toHaveAttribute('data-cover', 'true');

  // It shows on the board under Available.
  await page.goto('/app/listings?view=board');
  const card = page.getByTestId('board-column-available').locator(`[data-listing-id="${listingId}"]`);
  await expect(card).toBeVisible({ timeout: 20_000 });
});

test('agent drags a listing to On hold on the board and undoes it', async ({ page }) => {
  test.skip(!listingId, 'needs the listing from the previous test');
  await login(page, DEMO_USERS.agent);
  await page.goto('/app/listings?view=board');
  const available = page.getByTestId('board-column-available');
  const onHold = page.getByTestId('board-column-on_hold');
  const card = page.locator(`[data-testid="board-card"][data-listing-id="${listingId}"]`);
  await expect(available.locator(`[data-listing-id="${listingId}"]`)).toBeVisible({ timeout: 20_000 });

  const drag = async () => {
    await card.scrollIntoViewIfNeeded();
    const from = (await card.boundingBox())!;
    await onHold.scrollIntoViewIfNeeded();
    const to = (await onHold.boundingBox())!;
    const from2 = (await card.boundingBox()) ?? from;
    await page.mouse.move(from2.x + from2.width / 2, from2.y + from2.height / 2);
    await page.mouse.down();
    await page.mouse.move(from2.x + from2.width / 2 + 10, from2.y + from2.height / 2 + 10, { steps: 4 });
    await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 12 });
    await page.mouse.up();
  };
  await expect(async () => {
    await drag();
    await expect(onHold.locator(`[data-listing-id="${listingId}"]`)).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });

  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'moved to On hold' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(available.locator(`[data-listing-id="${listingId}"]`)).toBeVisible();
  await expect(page.getByText(/back to Available/)).toBeVisible();

  // Persisted: still Available after a reload.
  await page.reload();
  await expect(page.getByTestId('board-column-available').locator(`[data-listing-id="${listingId}"]`)).toBeVisible({ timeout: 20_000 });
});

test('table view opens the detail panel with all tabs, and E jumps to edit', async ({ page }) => {
  test.skip(!listingId, 'needs the listing from the first test');
  await login(page, DEMO_USERS.agent);
  await page.goto(`/app/listings?panel=${listingId}`);
  const panel = page.getByRole('dialog');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  for (const tab of ['Overview', 'Media', 'Owner', 'Matches', 'Activity', 'Documents', 'Publishing']) {
    await expect(panel.getByRole('tab', { name: new RegExp(`^${tab}`) })).toBeVisible();
  }
  await panel.getByRole('tab', { name: /^Publishing/ }).click();
  await expect(panel.getByTestId('panel-publish')).toHaveAttribute('data-state', 'checked');
  await panel.getByRole('tab', { name: /^Overview/ }).click();
  await page.keyboard.press('e');
  await expect(page).toHaveURL(new RegExp(`/app/listings/${listingId}$`));
});
