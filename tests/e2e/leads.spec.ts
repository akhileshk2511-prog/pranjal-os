import { expect, test, type Page } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

test.describe.configure({ mode: 'serial' });

// Seeded lead 0 always has this fake number (src/db/seed/leads.ts: +91 90000 3XXXX).
const KNOWN_PHONE = '9000030000';
const KNOWN_NAME = 'Farhan Examplelead';

const leadsGrid = (page: Page) => page.getByRole('grid', { name: 'Leads' }).filter({ visible: true });

async function openLeads(page: Page, query = '') {
  await page.goto(`/app/leads${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Leads' }).filter({ visible: true })).toBeVisible();
  // The sheet opened by ?new=1 hides the grid from the accessibility tree.
  if (!query.includes('new=1')) await expect(leadsGrid(page).getByRole('row').nth(1)).toBeVisible({ timeout: 15_000 });
}

test('typing a known phone in the new lead form shows "View existing lead"', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await openLeads(page, '?new=1');
  const sheet = page.getByRole('dialog', { name: 'New lead' });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Mobile').fill(KNOWN_PHONE);
  const card = sheet.getByTestId('duplicate-card');
  await expect(card).toBeVisible({ timeout: 5000 });
  await expect(card.getByText(KNOWN_NAME)).toBeVisible();
  await expect(card.getByText('Same mobile')).toBeVisible();
  await expect(card.getByRole('link', { name: 'View existing lead' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Re-engage' })).toBeVisible();
});

test('the orphan chip shows its count and filters to orphan leads', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await openLeads(page);
  const chip = page.getByTestId('orphan-chip').filter({ visible: true });
  await expect(chip).toBeVisible();
  const count = Number((await chip.locator('span').last().innerText()).trim());
  expect(count).toBeGreaterThan(0);
  await expect(async () => {
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true', { timeout: 1000 });
  }).toPass();
  await expect(page.getByText(new RegExp(`^${count} of \\d+$`)).filter({ visible: true })).toBeVisible();
  const ownerCell = leadsGrid(page).getByRole('row').nth(1).getByText(/Unassigned|\(inactive\)/);
  await expect(ownerCell).toBeVisible();
});

test('a caller sees masked phones', async ({ page }) => {
  await login(page, 'caller1@example.com');
  await openLeads(page);
  const phones = leadsGrid(page).getByTestId('lead-phone');
  await expect(phones.first()).toBeVisible();
  const n = Math.min(await phones.count(), 10);
  for (let i = 0; i < n; i++) await expect(phones.nth(i)).toContainText('XXX');
});

test('bulk reassign works, with undo', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await openLeads(page);
  const search = page.getByPlaceholder('Search name, code, mobile or email').filter({ visible: true });
  await search.fill(KNOWN_NAME);
  const row = leadsGrid(page).getByRole('row').filter({ hasText: KNOWN_NAME }).first();
  await expect(row).toBeVisible();
  const ownerBefore = (await row.getByRole('gridcell').nth(7).innerText()).trim();

  await row.getByRole('checkbox', { name: 'Select row' }).check();
  await page.getByRole('toolbar', { name: 'Bulk actions' }).getByRole('button', { name: 'Reassign' }).click();
  const dialog = page.getByRole('dialog', { name: /Reassign 1 lead/ });
  await expect(dialog).toBeVisible();
  const select = dialog.getByLabel('New owner');
  const options = await select.locator('option').allInnerTexts();
  const target = options.find((o) => o && o !== 'Choose a person' && o !== 'Nobody (unassign)' && o !== ownerBefore)!;
  await select.selectOption({ label: target });
  await dialog.getByRole('button', { name: 'Apply' }).click();

  await expect(page.getByText('Reassigned 1 lead')).toBeVisible();
  await expect(row.getByRole('gridcell').nth(7)).toHaveText(target);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Reassignment undone')).toBeVisible();
  await expect(row.getByRole('gridcell').nth(7)).toHaveText(ownerBefore);
});

test('contacts show role chips and open a panel with related leads', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await page.goto('/app/contacts');
  await expect(page.getByRole('heading', { level: 1, name: 'Contacts' }).filter({ visible: true })).toBeVisible();
  const roles = page.getByRole('toolbar', { name: 'Roles' }).filter({ visible: true });
  await expect(roles.getByRole('button', { name: /Tenant/ })).toBeVisible();
  await page.getByPlaceholder('Search name, mobile, email or tag').filter({ visible: true }).fill(KNOWN_NAME);
  const grid = page.getByRole('grid', { name: 'Contacts' }).filter({ visible: true });
  await expect(async () => {
    await grid.getByRole('row').filter({ hasText: KNOWN_NAME }).first().click();
    await expect(page.getByRole('dialog', { name: KNOWN_NAME })).toBeVisible({ timeout: 1000 });
  }).toPass();
  const panel = page.getByRole('dialog', { name: KNOWN_NAME });
  await expect(panel.getByRole('heading', { name: /Leads \(\d+\)/ })).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Consent log' })).toBeVisible();
});

test('opening a lead from the list mounts the lead record panel', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await openLeads(page);
  await leadsGrid(page).getByRole('row').nth(1).click();
  await expect(page).toHaveURL(/panel=/);
  await expect(page.getByRole('link', { name: 'Open full record' })).toBeVisible();
});

test('the full page new lead form loads with the requirement card', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await page.goto('/app/leads/new');
  const form = page.getByRole('form', { name: 'New lead' }).filter({ visible: true });
  await expect(form).toBeVisible();
  await expect(form.getByRole('heading', { name: 'Requirement' })).toBeVisible();
  await form.getByRole('radio', { name: 'Rent' }).click();
  await expect(form.getByLabel('Rent up to (per month)')).toBeVisible();
});
