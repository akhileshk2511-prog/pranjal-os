// M16-D: security headers on every page, cross-site uploads refused, the grievance page, and the DPDP request flow:
// export download, erasure that the logger cannot approve and a second director can.
import { expect, test } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const stamp = String(Date.now()).slice(-6);
const name = `Privacy E2E ${stamp}`;
let contactId = '';

test.beforeAll(async () => {
  const [org] = await sql<{ id: string }[]>`select id from organisations where slug = 'pranjal-properties'`;
  const phone = `+9190000${stamp.slice(-5)}`;
  const [c] = await sql<{ id: string }[]>`
    insert into contacts (organisation_id, full_name, primary_phone, phone_normalized, primary_email)
    values (${org!.id}, ${name}, ${phone}, ${phone.slice(-10)}, ${`privacy.${stamp}@example.com`}) returning id`;
  contactId = c!.id;
});

test.afterAll(async () => {
  await sql`delete from approval_requests where entity_type = 'dpdp_requests' and entity_id in (select id from dpdp_requests where contact_id = ${contactId})`;
  await sql`delete from dpdp_requests where contact_id = ${contactId}`;
  await sql`update contacts set deleted_at = coalesce(deleted_at, now()) where id = ${contactId}`;
  await sql.end();
});

test('pages carry security headers; cross-site uploads are refused; grievance page is up', async ({ request }) => {
  const home = await request.get('/');
  const h = home.headers();
  expect(h['content-security-policy']).toContain("frame-ancestors 'self'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(h['x-powered-by']).toBeUndefined();

  const cross = await request.post('/api/media/upload', { headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }, multipart: { file: { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') } } });
  expect(cross.status()).toBe(403);

  const g = await request.get('/legal/grievance');
  expect(g.status()).toBe(200);
  expect(await g.text()).toContain('Grievance officer');
});

test('director logs an export and downloads it; an erasure needs a second director', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await login(page, DEMO_USERS.director);
  await page.goto('/app/settings/privacy');
  await expect(page.getByTestId('consent-summary').filter({ visible: true })).toBeVisible();

  const logRequest = async (kind: string) => {
    await page.getByTestId('privacy-new').filter({ visible: true }).first().click();
    await page.getByLabel('Person').filter({ visible: true }).first().fill(name);
    await page.getByTestId('privacy-hits').filter({ visible: true }).first().getByRole('option', { name: new RegExp(name) }).click();
    await expect(page.getByTestId('privacy-picked').filter({ visible: true }).first()).toContainText(name);
    await page.getByLabel('They are asking for').filter({ visible: true }).first().selectOption(kind);
    await page.getByTestId('privacy-submit').filter({ visible: true }).first().click();
    await expect(page.locator(`[data-testid="privacy-row"][data-kind="${kind}"]`, { hasText: name }).filter({ visible: true }).first()).toBeVisible();
  };

  await logRequest('export');
  const row = page.locator('[data-testid="privacy-row"][data-kind="export"]', { hasText: name }).filter({ visible: true }).first();
  const [download] = await Promise.all([page.waitForEvent('download'), row.getByTestId('privacy-download').click()]);
  const path = await download.path();
  const { readFileSync } = await import('node:fs');
  const json = JSON.parse(readFileSync(path!, 'utf8')) as { contact: { full_name: string } };
  expect(json.contact.full_name).toBe(name);
  const [audit] = await sql<{ n: number }[]>`select count(*)::int as n from audit_logs where action = 'export' and entity_type = 'dpdp_requests' and created_at > now() - interval '5 minutes'`;
  expect(audit!.n).toBeGreaterThan(0);

  await logRequest('erasure');
  const er = page.locator('[data-testid="privacy-row"][data-kind="erasure"]', { hasText: name }).filter({ visible: true }).first();
  await expect(er).toContainText('waiting for approval');
  await er.getByTestId('privacy-approve').click();
  await expect(page.getByText('Someone else must approve an erasure you logged').first()).toBeVisible();

  const ctx = await browser.newContext();
  const mgr = await ctx.newPage();
  await login(mgr, 'roshan@example.com'); // the second director
  await mgr.goto('/app/settings/privacy');
  const mrow = mgr.locator('[data-testid="privacy-row"][data-kind="erasure"]', { hasText: name }).filter({ visible: true }).first();
  await mrow.getByTestId('privacy-approve').click();
  await expect(mgr.getByText('Approved. The contact is anonymised.').first()).toBeVisible();
  await ctx.close();

  const [c] = await sql<{ full_name: string; primary_phone: string | null }[]>`select full_name, primary_phone from contacts where id = ${contactId}`;
  expect(c).toEqual({ full_name: 'Erased contact', primary_phone: null });
});
