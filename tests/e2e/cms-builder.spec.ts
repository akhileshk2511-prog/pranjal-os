// M12 lane C (F12.10): a content editor builds a landing page from blocks, publishes it, a visitor's form
// reply becomes a lead, an older version is rolled back, and a redirect works on the next request.
// Content editors see only the website tools.
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1, onnotice: () => {} });
const CONTENT = 'content@example.com';
const stamp = Date.now().toString(36);
const path = `/lp/e2e-${stamp}`;
const oldPath = `/e2e-old-${stamp}`;
const phoneDigits = `90000${String(Date.now()).slice(-5)}`;

test.afterAll(async () => {
  const pages = await sql<{ id: string }[]>`select id from pages where slug = ${path}`;
  for (const p of pages) {
    await sql`delete from page_versions where page_id = ${p.id}`;
    await sql`delete from pages where id = ${p.id}`;
  }
  await sql`delete from redirects where from_path = ${oldPath} or to_path = ${path}`;
  await sql.end();
});

async function saved(page: Page) {
  await expect(page.getByTestId('save-state')).toHaveText('All changes saved', { timeout: 15_000 });
}

test('content editor lands on Pages and cannot open CRM screens', async ({ page }) => {
  await login(page, CONTENT);
  await expect(page).toHaveURL(/\/app\/cms\/pages$/);
  await expect(page.getByRole('link', { name: 'Pages', exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Leads', exact: true }).filter({ visible: true })).toHaveCount(0);
  await page.goto('/app/leads');
  await expect(page.getByTestId('no-access').filter({ visible: true })).toBeVisible();
  await page.goto('/app/cms/forms');
  await expect(page.getByText('Replies include contact details, so they are not shown here.').filter({ visible: true })).toBeVisible();
});

test('editor builds, publishes, collects a lead, rolls back and adds a redirect', async ({ page, browser, request }) => {
  test.setTimeout(150_000);
  await login(page, CONTENT);
  await page.goto('/app/cms/pages');

  // New page from the blank layout.
  await page.getByTestId('new-page').filter({ visible: true }).click();
  await page.getByLabel('Title').fill(`E2E offer ${stamp}`);
  await page.getByLabel('Web address').fill(path);
  await page.getByText('Just a hero to start').click();
  await page.getByTestId('create-page').click();
  await expect(page).toHaveURL(/\/app\/cms\/pages\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  const builder = page.getByTestId('builder').filter({ visible: true });
  await expect(builder).toBeVisible();

  // Hero heading.
  await builder.getByTestId('outline-row').first().getByRole('button', { name: /^Hero / }).click();
  const inspector = builder.getByTestId('inspector');
  await inspector.getByLabel('Heading', { exact: true }).fill(`Version one ${stamp}`);

  // FAQ with one question.
  await builder.getByTestId('palette-faq').click();
  await inspector.getByLabel('Heading', { exact: true }).fill('Common questions');
  await inspector.getByRole('button', { name: 'Add question' }).click();
  await inspector.getByRole('textbox', { name: 'Question' }).fill('Is brokerage charged on rentals?');
  await inspector.getByRole('textbox', { name: 'Answer' }).fill('Placeholder answer for the test.');

  // Contact form, then move it above the questions with the keyboard-friendly arrows.
  await builder.getByTestId('palette-form').click();
  await inspector.getByLabel('Form', { exact: true }).selectOption('contact');
  await inspector.getByLabel('Heading', { exact: true }).fill('Talk to us');
  const rows = builder.getByTestId('outline-row');
  await expect(rows).toHaveCount(3);
  await rows.nth(2).getByRole('button', { name: 'Move up' }).click();
  await expect(rows.nth(1)).toHaveAttribute('data-block-type', 'form');
  await saved(page);

  // Live preview renders the real blocks from the saved draft.
  const preview = page.frameLocator('[data-testid="preview-frame"]');
  await expect(preview.getByRole('heading', { name: `Version one ${stamp}` })).toBeVisible({ timeout: 20_000 });
  await expect(preview.getByText('Is brokerage charged on rentals?')).toBeVisible();

  // Publish version 1.
  await builder.getByTestId('open-publish').click();
  await page.getByTestId('confirm-publish').click();
  await expect(page.getByText('Published version 1')).toBeVisible({ timeout: 15_000 });

  // A visitor sees it and sends the form; the reply becomes a lead with the consent text.
  const visitorCtx = await browser.newContext();
  const visitor = await visitorCtx.newPage();
  await visitor.goto(path);
  await expect(visitor.getByRole('heading', { level: 1, name: `Version one ${stamp}` })).toBeVisible();
  const form = visitor.getByTestId('cms-form-contact');
  await form.getByLabel('Your name').fill('E2E Visitor');
  await form.getByLabel('Mobile number').fill(phoneDigits);
  await form.getByLabel('Looking to').selectOption('Rent');
  await form.getByRole('checkbox').last().check();
  await form.getByRole('button', { name: 'Send' }).click();
  await expect(visitor.getByTestId('cms-form-ok')).toContainText('Thank you');
  const [sub] = await sql<{ lead_id: string; consent_given: boolean; data: Record<string, unknown> }[]>`
    select s.lead_id, s.consent_given, s.data from form_submissions s join forms f on f.id = s.form_id
    where f.key = 'contact' and s.page_url = ${path} order by s.created_at desc limit 1`;
  expect(sub?.lead_id).toBeTruthy();
  expect(sub!.consent_given).toBe(true);
  expect(sub!.data.looking_for).toBe('Rent');
  const [lead] = await sql<{ intent: string | null }[]>`select l.intent::text from leads l where l.id = ${sub!.lead_id}`;
  expect(lead).toBeTruthy();

  // Version 2, then roll back to version 1.
  await builder.getByTestId('outline-row').first().getByRole('button', { name: /^Hero / }).click();
  await inspector.getByLabel('Heading', { exact: true }).fill(`Version two ${stamp}`);
  await saved(page);
  await builder.getByTestId('open-publish').click();
  await page.getByTestId('confirm-publish').click();
  await expect(page.getByText('Published version 2')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await (await request.get(path)).text()).includes(`Version two ${stamp}`), { timeout: 15_000 }).toBe(true);

  await page.reload();
  await page.getByTestId('open-versions').filter({ visible: true }).click();
  await expect(page.getByTestId('version-row')).toHaveCount(2);
  await page.getByTestId('rollback-1').click();
  await expect.poll(async () => (await (await request.get(path)).text()).includes(`Version one ${stamp}`), { timeout: 15_000 }).toBe(true);
  const [count] = await sql<{ n: number }[]>`select count(*)::int as n from page_versions v join pages p on p.id = v.page_id where p.slug = ${path}`;
  expect(count?.n).toBe(3);

  // Redirect from an old address; applies without a restart.
  // The rollback refreshes the editor route; let that navigation settle first.
  await page.waitForTimeout(1_500);
  await page.goto('/app/cms/redirects');
  await page.getByTestId('new-redirect').filter({ visible: true }).click();
  await page.getByLabel('From').fill(oldPath);
  await page.getByLabel('To', { exact: true }).fill(path);
  await page.getByTestId('save-redirect').click();
  await expect(page.getByTestId('redirect-row').filter({ hasText: oldPath })).toBeVisible();
  await expect
    .poll(async () => {
      const r = await request.get(oldPath, { maxRedirects: 0 });
      return `${r.status()} ${new URL(r.headers().location ?? 'http://x/', 'http://x').pathname}`;
    }, { timeout: 20_000 })
    .toBe(`301 ${path}`);
  await visitorCtx.close();
});
