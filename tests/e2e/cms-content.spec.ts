import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';
import { login } from './fixtures';

// M12 lane D: the content editor writes and publishes a post in the TipTap editor and it is live on /blog with
// Article JSON-LD and no editor code; the media library takes a bulk upload, suggests a caption and saves alt
// text; an area guide edit shows on the public area page. Needs the demo seed. Tests clean up after themselves.

const CONTENT = 'content@example.com';

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

// 16x16 grey PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAHElEQVQokWOoIBEwjGogAjAQowgZjGogBtA+lABjWWgQrlQ/lQAAAABJRU5ErkJggg==',
  'base64',
);

const visible = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });

test.describe('M12 blog, media and area content', () => {
  test('public blog and guides render seeded posts fast, and a scheduled post stays hidden', async ({ page }) => {
    const t0 = Date.now();
    await page.goto('/blog');
    await expect(page.getByRole('heading', { level: 1, name: 'From the team' })).toBeVisible();
    const cards = page.getByTestId('post-cards').filter({ visible: true }).first();
    await expect(cards.getByText('Before you pay a token for a rental flat')).toBeVisible();
    await expect(cards.getByText('How new metro lines change a home search')).toHaveCount(0); // scheduled
    await expect(cards.getByText('Questions to ask a housing society before you buy')).toHaveCount(0); // draft
    console.log(`[cms e2e] /blog visible in ${Date.now() - t0} ms`);

    await page.goto('/blog/category/renting');
    await expect(page.getByRole('heading', { level: 1, name: 'Renting' })).toBeVisible();

    await page.goto('/guides');
    await expect(page.getByRole('link', { name: /Token amount safety/ })).toBeVisible();
    await page.goto('/guides/maharera-explained');
    await expect(page.getByRole('heading', { level: 1, name: 'MahaRERA explained for home buyers' })).toBeVisible();
    await expect(page.getByText(/Sample post for the demo/).first()).toBeVisible();

    // A scheduled post is not public. Dev answers 404; a production build streams the not-found page on a 200
    // with robots noindex (Cache Components), so accept either, and the article must not be there.
    const res = await page.goto('/blog/how-new-metro-lines-change-a-home-search');
    if (res?.status() !== 404) {
      expect(res?.status()).toBe(200);
      await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    }
    await expect(page.getByRole('heading', { level: 1, name: /metro lines/i })).toHaveCount(0);
  });

  test('content editor writes a post in the editor, publishes it, and it is live with Article JSON-LD', async ({ page }) => {
    const slug = `e2e-post-${Date.now()}`;
    try {
      await login(page, CONTENT);
      await page.goto('/app/cms/posts');
      await visible(page, 'new-post').click();
      await expect(page).toHaveURL(/\/app\/cms\/posts\/new/);
      await visible(page, 'post-title').fill('E2E post about first week checks');
      await visible(page, 'post-slug').fill(slug);
      await visible(page, 'post-excerpt').fill('A short test summary for the list and search results.');

      const editor = visible(page, 'post-editor');
      await editor.click();
      await page.keyboard.type('Checks for your first week in a new flat. ');
      await page.keyboard.type('Take photos of every room and note the meter readings on day one, then send them to the owner.');
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: 'Heading', exact: true }).filter({ visible: true }).click();
      await page.keyboard.type('Keys and the society');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Count the keys and register with the society office in the first week.');

      await visible(page, 'related-search').fill('PP-R');
      await page.getByRole('button', { name: /^PP-R-/ }).filter({ visible: true }).first().click();
      await expect(visible(page, 'related-listings').locator('li')).toHaveCount(1);

      await visible(page, 'post-publish').click();
      await expect(page).toHaveURL(/\/app\/cms\/posts\/[0-9a-f-]{36}$/, { timeout: 20_000 });
      await expect(visible(page, 'status-badge').first()).toHaveText('Published');

      const t0 = Date.now();
      await page.goto(`/blog/${slug}`);
      await expect(page.getByRole('heading', { level: 1, name: 'E2E post about first week checks' })).toBeVisible();
      console.log(`[cms e2e] new post page visible in ${Date.now() - t0} ms`);
      const body = page.getByTestId('post-body').filter({ visible: true });
      await expect(body.getByRole('heading', { level: 2, name: 'Keys and the society' })).toBeVisible();
      await expect(body).toContainText('meter readings on day one');
      await expect(page.getByRole('heading', { name: 'Homes mentioned in this post' })).toBeVisible();
      // Server-rendered HTML only: nothing editable, no editor in the page.
      await expect(page.locator('[contenteditable="true"]')).toHaveCount(0);
      await expect(page.locator('.ProseMirror')).toHaveCount(0);
      const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
      const article = ld.map((t) => JSON.parse(t) as unknown).flat().find((x) => (x as { '@type'?: string })['@type'] === 'Article') as Record<string, unknown> | undefined;
      expect(article?.headline).toBe('E2E post about first week checks');
      expect((article?.author as { '@type': string })['@type']).toBe('Person');

      await page.goto('/blog');
      await expect(page.getByTestId('post-cards').filter({ visible: true }).first().getByText('E2E post about first week checks')).toBeVisible();
    } finally {
      await db((sql) => sql`delete from posts where slug = ${slug}`);
    }
  });

  test('media library: bulk upload into a folder, caption suggestion, alt text', async ({ page }) => {
    const folderName = `E2E folder ${Date.now()}`;
    try {
      await login(page, CONTENT);
      await page.goto('/app/cms/media');
      await visible(page, 'new-folder').fill(folderName);
      await page.getByRole('button', { name: 'Add', exact: true }).filter({ visible: true }).first().click();
      await page.getByTestId('folders').filter({ visible: true }).getByRole('button', { name: new RegExp(folderName) }).click();
      await expect(page).toHaveURL(/folder=/);

      await page.getByTestId('media-upload').setInputFiles([
        { name: 'e2e-kitchen.png', mimeType: 'image/png', buffer: PNG },
        { name: 'e2e-balcony-view.png', mimeType: 'image/png', buffer: PNG },
      ]);
      const grid = visible(page, 'media-grid');
      await expect(grid.getByTestId('media-item')).toHaveCount(2, { timeout: 15_000 });

      await page.getByRole('checkbox', { name: 'Select e2e-kitchen.png' }).filter({ visible: true }).check();
      await visible(page, 'suggest-captions').click();
      await grid.getByRole('button', { name: 'Details for e2e-kitchen.png' }).click();
      const details = visible(page, 'media-details');
      await expect(details.getByTestId('ai-suggestion')).toContainText('Kitchen');
      await details.getByTestId('use-suggestion').click();
      await expect(visible(page, 'media-alt')).toHaveValue(/Kitchen/);

      await visible(page, 'media-alt').fill('Test kitchen photo');
      await visible(page, 'media-save').click();
      await expect(page.getByText('Saved').first()).toBeVisible();
      const [row] = await db((sql) => sql<{ alt: string; ai_caption: string }[]>`select alt, ai_caption from media where original_name = 'e2e-kitchen.png' and deleted_at is null order by created_at desc limit 1`);
      expect(row?.alt).toBe('Test kitchen photo');
      expect(row?.ai_caption).toBe('Kitchen');
    } finally {
      await db(async (sql) => {
        await sql`delete from media where original_name in ('e2e-kitchen.png', 'e2e-balcony-view.png')`;
        await sql`delete from media_folders where name = ${folderName}`;
      });
    }
  });

  test('area guide edit shows on the public area page', async ({ page }) => {
    const before = await db(async (sql) => {
      const [g] = await sql<{ id: string; intro: string | null; status: string; last_reviewed_at: Date | null }[]>`
        select g.id, g.intro, g.status, g.last_reviewed_at from area_guides g join micro_markets mm on mm.id = g.micro_market_id
        where mm.slug = 'oshiwara' and g.deleted_at is null`;
      const [mm] = await sql<{ id: string }[]>`select id from micro_markets where slug = 'oshiwara'`;
      return { g, mmId: mm!.id };
    });
    const intro = `Oshiwara test intro ${Date.now()}.`;
    try {
      await login(page, CONTENT);
      await page.goto('/app/cms/areas');
      await page.getByTestId('areas-table').filter({ visible: true }).getByRole('link', { name: 'Oshiwara', exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/app/cms/areas/${before.mmId}`));
      await visible(page, 'area-intro').fill(intro);
      await visible(page, 'area-reviewed').check();
      await visible(page, 'area-publish').click();
      await expect(page.getByText(/Published|Saved/).first()).toBeVisible();

      await page.goto('/areas/oshiwara');
      await expect(page.getByText(intro).first()).toBeVisible();
    } finally {
      await db(async (sql) => {
        if (before.g) await sql`update area_guides set intro = ${before.g.intro}, status = ${before.g.status}, last_reviewed_at = ${before.g.last_reviewed_at} where id = ${before.g.id}`;
        else await sql`delete from area_guides where micro_market_id = ${before.mmId}`;
      });
    }
  });
});
