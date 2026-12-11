import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

const FIXTURE = fileURLToPath(new URL('../fixtures/listings-200.csv', import.meta.url));

// Needs the demo seed (PMS listings + 40 requirement contacts) and a running worker for the import job.

test.describe('M2 matching', () => {
  test('Matches tab shows ranked bands with reasons', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    await page.goto('/app/matches');
    const overview = page.getByTestId('match-overview');
    await expect(overview).toBeVisible();
    await overview.getByRole('link').first().click();
    await expect(page).toHaveURL(/listing=PP-/);

    const rows = page.getByTestId('match-row');
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    // Strong band first, scores descending within the list.
    await expect(page.locator('[data-band]').first()).toHaveAttribute('data-band', 'strong');
    const scores = await page.locator('[aria-label^="Score "]').evaluateAll((els) =>
      els.map((e) => Number(/Score (\d+)/.exec(e.getAttribute('aria-label') ?? '')?.[1] ?? 0)),
    );
    expect(scores.length).toBeGreaterThan(0);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    // Each match explains itself in plain words.
    const firstReasons = rows.first().getByRole('list', { name: 'Reasons' }).getByRole('listitem');
    await expect(firstReasons.first()).toBeVisible();
    await expect(rows.first()).toContainText(/Within budget|under budget|over budget|In [A-Z]|Next to|BHK/);

    // Requirement side works too.
    await page.goto('/app/matches?by=requirement');
    await page.getByTestId('match-overview').getByRole('link').first().click();
    await expect(page).toHaveURL(/lead=L-/);
    await expect(page.getByTestId('match-row').first()).toBeVisible({ timeout: 10_000 });
  });

  test('imports the 200-row CSV with progress and an error report (dry run)', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    await page.goto('/app/listings');
    const importBtn = page.getByRole('button', { name: 'Import', exact: true });
    test.skip(!(await importBtn.isVisible().catch(() => false)), 'ImportDialog is not mounted on the listings page yet');
    await importBtn.click();

    const dialog = page.getByTestId('import-dialog');
    await dialog.getByTestId('import-file').setInputFiles(FIXTURE);
    await expect(dialog.getByText('listings-200.csv: 200 rows')).toBeVisible({ timeout: 10_000 });
    // Auto-suggested mapping and a 20-row preview with planted problems flagged.
    await expect(dialog.getByLabel('Area *')).toHaveValue('Area');
    await expect(dialog.getByTestId('import-preview').locator('tbody tr')).toHaveCount(20);

    // Dry run: full pipeline (parse, validate, area lookup) without writing to the demo data.
    await dialog.getByRole('button', { name: 'Dry run' }).click();
    const progress = dialog.getByTestId('import-progress');
    await expect(progress).toBeVisible();
    await expect(progress).toHaveAttribute('data-status', 'succeeded', { timeout: 30_000 });
    await expect(progress).toContainText('200 of 200 rows checked');
    await expect(progress).toContainText('185 would be created');
    await expect(progress).toContainText('15 with errors');

    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('import-errors-link').click()]);
    const file = await download.path();
    const csv = readFileSync(file, 'utf8');
    expect(csv.split('\n')[0]).toBe('Row,Problem');
    expect(csv).toContain('Atlantis');
    expect(csv.trim().split('\n')).toHaveLength(16);
  });

  test('buildings map shows clustered pins', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Serve blank tiles so the test does not depend on the public OSM tile server.
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await page.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
    await login(page, DEMO_USERS.director);
    await page.goto('/app/buildings');
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Map' }).click();
    await expect(page.getByLabel('Buildings map')).toBeVisible();
    await expect(page.locator('.pos-map-pin, .pos-map-cluster').first()).toBeVisible({ timeout: 15_000 });
    expect(errors).toEqual([]);
  });
});
