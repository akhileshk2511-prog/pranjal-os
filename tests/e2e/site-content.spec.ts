// Lane S3: area guide counts match search pages, a calculator works, and the owner form creates a lead the
// director's organisation can see. Uses a fake +91 90000 7XXXX number and cleans up after itself.
import { expect, test } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const phone = `90000${7}${String(Date.now()).slice(-4)}`;

async function cleanup() {
  const leads = await sql<{ id: string; contact_id: string }[]>`
    select l.id, l.contact_id from leads l join contacts c on c.id = l.contact_id where c.phone_normalized like ${'%' + phone}`;
  for (const l of leads) {
    await sql`delete from activities where lead_id = ${l.id}`;
    await sql`delete from utm_touches where lead_id = ${l.id}`;
    await sql`delete from lead_enquiries where lead_id = ${l.id}`;
    await sql`delete from assignment_log where lead_id = ${l.id}`;
    await sql`delete from tasks where lead_id = ${l.id}`;
    await sql`delete from leads where id = ${l.id}`;
    await sql`delete from contact_consents where contact_id = ${l.contact_id}`;
    await sql`delete from contacts where id = ${l.contact_id}`;
  }
}

test.afterAll(async () => {
  await cleanup().catch(() => {});
  await sql.end();
});

const countOf = (text: string | null): number => {
  const m = /([\d,]+)\s+propert/.exec(text ?? '');
  return m ? Number(m[1]!.replace(/,/g, '')) : 0;
};

test('area guide counts equal the search page counts', async ({ page }) => {
  test.setTimeout(90_000);
  for (const slug of ['lokhandwala', 'andheri-west']) {
    await page.goto(`/areas/${slug}`);
    await expect(page.locator('h1').filter({ visible: true })).toBeVisible();
    const rent = Number(await page.getByTestId('area-rent-count').filter({ visible: true }).locator('span').first().textContent());
    const buy = Number(await page.getByTestId('area-buy-count').filter({ visible: true }).locator('span').first().textContent());
    const types = (await page.locator('script[type="application/ld+json"]').allTextContents()).flatMap((b) => {
      const d = JSON.parse(b) as unknown;
      return (Array.isArray(d) ? d : [d]).map((x) => (x as { '@type': string })['@type']);
    });
    expect(types).toEqual(expect.arrayContaining(['Place', 'BreadcrumbList']));

    await page.goto(`/rent/${slug}`);
    expect(countOf(await page.getByTestId('search-count').filter({ visible: true }).textContent()), `rent ${slug}`).toBe(rent);
    await page.goto(`/buy/${slug}`);
    expect(countOf(await page.getByTestId('search-count').filter({ visible: true }).textContent()), `buy ${slug}`).toBe(buy);
  }
});

test('stamp duty calculator updates the total', async ({ page }) => {
  await page.goto('/calculators/stamp-duty');
  const total = page.getByTestId('calc-total').filter({ visible: true }).first();
  await expect(total).toBeVisible();
  const before = await total.textContent();
  const value = page.getByLabel(/Agreement value/i).filter({ visible: true }).first();
  await value.fill('10000000');
  await expect(total).not.toHaveText(before ?? '');
  // ₹1 Cr for a man in Mumbai: 6% stamp duty (5% + 1% metro cess) = ₹6,00,000 plus ₹30,000 registration (capped).
  await expect(total).toContainText('6,30,000');
  await page.getByText('Woman', { exact: true }).filter({ visible: true }).first().click();
  await expect(total).toContainText('5,30,000');
});

test('owner form creates an owner lead for the director', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/sell-or-rent-your-property');
  const form = page.getByTestId('owner-form').filter({ visible: true });
  await form.getByText('Sell it').click();
  await form.getByLabel('Locality').selectOption({ label: 'Lokhandwala' });
  await form.getByLabel('Building or society').fill('E2E Test Society');
  await form.getByLabel('Your name').fill('E2E Owner');
  await form.getByLabel('Mobile number').fill(phone);
  await form.getByLabel(/I agree that Pranjal Properties/).check();
  await form.getByRole('button', { name: 'Submit property' }).click();
  await expect(page.getByTestId('owner-form-ok').filter({ visible: true })).toBeVisible({ timeout: 15_000 });

  await login(page, DEMO_USERS.director);
  const [lead] = await sql<{ id: string; source: string; org: string }[]>`
    select l.id, s.key as source, o.slug as org from leads l
    join contacts c on c.id = l.contact_id join lead_sources s on s.id = l.source_id
    join organisations o on o.id = l.organisation_id
    where c.phone_normalized like ${'%' + phone}`;
  expect(lead?.source).toBe('website');
  expect(lead?.org).toBe('pranjal-properties');
  const [enq] = await sql<{ msg: string }[]>`select coalesce(message, '') as msg from lead_enquiries where lead_id = ${lead!.id} limit 1`;
  expect(enq?.msg ?? '').toContain('E2E Test Society');
});
