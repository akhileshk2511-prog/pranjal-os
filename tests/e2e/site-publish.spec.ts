// Lane S1: a PMS edit reaches the public site within seconds (tag invalidation, no full rebuild).
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { formatRent } from '../../src/lib/format';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });

async function dbRent(id: string): Promise<number> {
  const [r] = await sql<{ rent: string }[]>`select rent_paise_monthly::text as rent from listings where id = ${id}`;
  return Number(r?.rent);
}

/** The money field reformats on focus, so select its text and type over it rather than fill(). */
async function setRent(page: Page, rupees: number): Promise<void> {
  const rent = page.locator('#f-rentPaiseMonthly');
  await expect(rent).toBeVisible({ timeout: 30_000 });
  await rent.click();
  await expect(rent).toHaveValue(/^\d+$/);
  await rent.press('ControlOrMeta+a');
  await rent.pressSequentially(String(rupees));
  await expect(rent).toHaveValue(String(rupees));
  await rent.press('Tab');
}

test.afterAll(async () => {
  await sql.end();
});

test('director edits a published rental price and /rent shows it within 10 s', async ({ page }) => {
  test.setTimeout(90_000);

  // Newest published residential rental: it is on page 1 of /rent (default sort is newest).
  const [row] = await sql<{ id: string; code: string; rent: string }[]>`
    select l.id, l.code, l.rent_paise_monthly::text as rent from listings l
    join organisations o on o.id = l.organisation_id and o.slug = 'pranjal-properties'
    where l.is_published and l.deleted_at is null and l.segment = 'residential' and l.listing_type = 'rent'
      and l.status in ('available','on_hold','under_offer') and l.rent_paise_monthly is not null
    order by l.published_at desc nulls last, l.id desc limit 1`;
  expect(row, 'seeded published rental').toBeTruthy();
  const original = Number(row!.rent);

  // Warm the cache so the test proves invalidation, not a cold render.
  await page.goto('/rent');
  const card = page.locator(`[data-testid="listing-card"][data-code="${row!.code}"]`);
  await expect(card).toBeVisible();

  // A distinct new rent whose compact label differs from the original (₹5,000 more, rounded to ₹5,000).
  const newRupees = Math.round(original / 100 / 5000) * 5000 + 5000;
  const expected = formatRent(newRupees * 100);
  expect(expected).not.toBe(formatRent(original));

  try {
    await login(page, DEMO_USERS.director);
    await page.goto(`/app/listings/${row!.id}`);
    await setRent(page, newRupees);
    // The form shows "Saved" before any edit, so wait for the row itself to change.
    await expect.poll(() => dbRent(row!.id), { timeout: 10_000 }).toBe(newRupees * 100);
    const savedAt = Date.now();

    // Poll the public page with fresh navigations; must show the new price within 10 s of the save.
    await expect
      .poll(
        async () => {
          await page.goto('/rent');
          return (await card.textContent()) ?? '';
        },
        { timeout: 10_000, intervals: [250, 500, 1000] },
      )
      .toContain(expected);
    expect(Date.now() - savedAt).toBeLessThan(10_000);
  } finally {
    // Put the seed back through the app (so the site cache is invalidated too); SQL only as a fallback.
    try {
      await page.goto(`/app/listings/${row!.id}`);
      await setRent(page, original / 100);
      await expect.poll(() => dbRent(row!.id), { timeout: 10_000 }).toBe(original);
    } catch {
      await sql`update listings set rent_paise_monthly = ${original} where id = ${row!.id}`;
    }
  }
});
