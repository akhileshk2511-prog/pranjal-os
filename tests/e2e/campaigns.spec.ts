// M5 lane A: campaign wizard, public REST API attribution and the embeddable form.
// Uses fake +91 90000 6XXXX numbers only.
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

test.describe.configure({ mode: 'serial' });

const stamp = String(Date.now()).slice(-5);
const name = `E2E campaign ${stamp}`;
const code = `e2e-campaign-${stamp}`;
// The "partner site" is this server reached as 127.0.0.1: a different origin from localhost but still loopback,
// so Chrome's local network access rules do not block the cross-origin script and fetch.
// A stand-in partner site on its own port, served by the test itself (see the embed test).
const PARTNER_PORT = 3999;
const partnerOrigin = `http://127.0.0.1:${PARTNER_PORT}`;
let campaignUrl = '';
let formKey = '';
let apiKey = '';

test('director creates a campaign via the wizard with a tracking number, email and embed form', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page, DEMO_USERS.director);
  await page.goto('/app/campaigns/new');
  const v = <T extends import('@playwright/test').Locator>(l: T) => l.filter({ visible: true }).first();

  await v(page.getByLabel('Campaign name')).fill(name);
  await v(page.getByLabel('Type', { exact: true })).selectOption('brand');
  await v(page.getByRole('button', { name: 'Create and continue' })).click();
  await expect(page).toHaveURL(/\/app\/campaigns\/[0-9a-f-]{36}\?step=2/, { timeout: 15_000 });
  campaignUrl = page.url().split('?')[0]!;

  // Step 2: tracking email
  await v(page.getByRole('button', { name: 'Add tracking email' })).click();
  await expect(v(page.getByTestId('tracking-email'))).toHaveText(`leads+${code}@inbound.local`);

  // Step 3: tracking number
  await v(page.getByRole('button', { name: 'Continue' })).click();
  await expect(page).toHaveURL(/step=3/);
  await v(page.getByLabel('Where is it used')).fill('E2E hoarding');
  await v(page.getByRole('button', { name: 'Allocate number' })).click();
  await expect(v(page.getByTestId('tracking-number'))).toHaveText(/^\+91 22 \d{4} \d{4}$/);

  // Step 4: embedded form channel allowed on the partner site
  await v(page.getByRole('button', { name: 'Continue' })).click();
  await expect(page).toHaveURL(/step=4/);
  await v(page.getByLabel('Channel', { exact: true })).selectOption('website_embed');
  await v(page.getByLabel('Websites allowed to post', { exact: true })).fill(partnerOrigin);
  await v(page.getByRole('button', { name: 'Add channel' })).click();
  const ref = v(page.getByTestId('channel-ref'));
  await expect(ref).toHaveText(/^fk_/);
  formKey = (await ref.textContent())!.trim();
  await expect(v(page.getByTestId('embed-snippet'))).toContainText(`data-form-key="${formKey}"`);

  // Step 5, then review and activate
  await v(page.getByRole('button', { name: 'Continue' })).click();
  await expect(page).toHaveURL(/step=5/);
  await v(page.getByRole('button', { name: 'Continue' })).click();
  await expect(page).toHaveURL(/step=6/);
  await expect(v(page.getByTestId('utm-links'))).toContainText(`utm_campaign=${code}`);
  await v(page.getByRole('button', { name: 'Activate campaign' })).click();
  await expect(v(page.getByTestId('campaign-status'))).toHaveText('Active');

  await page.goto('/app/campaigns');
  await expect(v(page.getByRole('link', { name }))).toBeVisible();
});

test('director creates an API key, shown once', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await page.goto('/app/settings/api-keys');
  const v = <T extends import('@playwright/test').Locator>(l: T) => l.filter({ visible: true }).first();
  // Retry the click until the dialog opens (the first click can land before hydration).
  await expect(async () => {
    await v(page.getByRole('button', { name: 'New API key' })).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  await page.getByLabel('Name').fill(`E2E key ${stamp}`);
  await page.getByRole('checkbox', { name: 'Read leads' }).check();
  await page.getByRole('button', { name: 'Create key' }).click();
  const shown = page.getByTestId('new-api-key');
  await expect(shown).toHaveText(/^pos_[A-Za-z0-9]{10}_[A-Za-z0-9]{32}$/);
  apiKey = (await shown.textContent())!.trim();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(v(page.getByText(`E2E key ${stamp}`))).toBeVisible();
});

test('POST /api/v1/leads with utm_campaign lands a lead attributed to the campaign and routed', async ({ request }) => {
  expect(apiKey).not.toBe('');
  const unauth = await request.post('/api/v1/leads', { data: {} });
  expect(unauth.status()).toBe(401);

  const res = await request.post('/api/v1/leads', {
    headers: { Authorization: `Bearer ${apiKey}` },
    data: {
      name: 'Api Test Person',
      phone: `+91 90000 6${stamp.slice(-4)}`,
      intent: 'rent',
      utm_source: 'partner_crm',
      utm_campaign: code,
      consent: { text: 'Agreed to be contacted about this enquiry' },
    },
  });
  expect(res.status()).toBe(201);
  const body = (await res.json()) as { lead_code: string; campaign_code: string | null; owner_assigned: boolean };
  expect(body.campaign_code).toBe(code);
  expect(body.owner_assigned).toBe(true);
  expect(res.headers()['x-ratelimit-limit']).toBeTruthy();

  const read = await request.get(`/api/v1/leads/${body.lead_code}`, { headers: { Authorization: `Bearer ${apiKey}` } });
  expect(read.status()).toBe(200);
  const lead = (await read.json()) as { campaign_code: string; owner: string | null; source: string; contact: { phone_masked: string } };
  expect(lead).toMatchObject({ campaign_code: code, source: 'api' });
  expect(lead.owner).toBeTruthy();
  expect(lead.contact.phone_masked).toContain('XXX');

  // Scope: this key cannot read listings.
  const listings = await request.get('/api/v1/listings', { headers: { Authorization: `Bearer ${apiKey}` } });
  expect(listings.status()).toBe(403);
});

test('embed snippet on a partner page submits a lead', async ({ page, baseURL }) => {
  expect(formKey).not.toBe('');
  // Serve the partner page ourselves so it carries the partner's headers, not this app's CSP.
  const html = `<!doctype html><html><body><h1>Partner blog</h1><div id="pranjal-form"></div>
     <script src="${baseURL}/embed/form.js" data-form-key="${formKey}" data-target="#pranjal-form"></script></body></html>`;
  const { createServer } = await import('node:http');
  const partner = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(html);
  });
  await new Promise<void>((resolve) => partner.listen(PARTNER_PORT, '127.0.0.1', resolve));
  page.on('close', () => partner.close());
  await page.goto(`${partnerOrigin}/partner-blog`);
  const form = page.getByTestId('pranjal-embed-form');
  await expect(form).toBeVisible();
  await form.getByLabel('Name').fill('Embed Test Person');
  await form.getByLabel('Mobile number').fill(`90000 6${String(Number(stamp.slice(-4)) + 1).padStart(4, '0').slice(-4)}`);
  await form.getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Send enquiry' }).click();
  await expect(form).toHaveAttribute('data-state', 'sent', { timeout: 15_000 });
  await expect(form).toContainText('Thank you');
});

test('the campaign shows the attributed leads', async ({ page }) => {
  expect(campaignUrl).not.toBe('');
  await login(page, DEMO_USERS.director);
  await page.goto('/app/campaigns');
  const row = page.getByTestId('campaign-row').filter({ hasText: name }).filter({ visible: true }).first();
  await expect(row).toBeVisible();
  // Two leads: one from the API, one from the embedded form.
  await expect(row.getByRole('cell').nth(3)).toHaveText('2');
});
