import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

test.describe.configure({ mode: 'serial' });

test('director creates an owner, adds a property and a mandate, and sees it on the owner panel', async ({ page }) => {
  const stamp = String(Date.now()).slice(-5);
  const name = `E2E Owner ${stamp}`;
  // Fake demo number range only (+91 90000 xxxxx).
  const phone = `90000 ${stamp}`;

  await login(page, DEMO_USERS.director);
  await page.goto('/app/owners');
  await expect(page.getByRole('heading', { level: 1, name: 'Owners and landlords' })).toBeVisible();

  // Retry until hydrated: a click before hydration does nothing.
  const ownerSheet = page.getByRole('dialog', { name: 'Add owner or landlord' });
  await expect(async () => {
    await page.getByRole('button', { name: 'Add owner' }).first().click();
    await expect(ownerSheet).toBeVisible({ timeout: 1000 });
  }).toPass();
  await ownerSheet.getByLabel('Full name').fill(name);
  await ownerSheet.getByLabel('Mobile').fill(phone);
  await ownerSheet.getByRole('button', { name: 'Add owner' }).click();
  await expect(page.getByText(`Added ${name}`)).toBeVisible();

  // The new owner's panel opens on its own.
  const panel = page.getByRole('dialog', { name });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/panel=/);

  // Add a new property to the owner.
  await panel.getByRole('tab', { name: /Properties/ }).click();
  await panel.getByRole('button', { name: 'Add property' }).click();
  const propSheet = page.getByRole('dialog', { name: 'Add property to owner' });
  await propSheet.getByRole('button', { name: 'New property' }).click();
  await propSheet.getByLabel('BHK').fill('2');
  await propSheet.getByLabel('Carpet sq ft').fill('720');
  await propSheet.getByRole('button', { name: 'Add property' }).click();
  await expect(page.getByText('Property added to owner')).toBeVisible();
  await expect(panel.getByText(/2 BHK/).first()).toBeVisible();

  // Add a mandate: exclusive, 1 month of rent commission (defaults), 3 months.
  await panel.getByRole('tab', { name: /Mandates/ }).click();
  await panel.getByRole('button', { name: 'Add mandate' }).click();
  const mandateSheet = page.getByRole('dialog', { name: 'Add mandate' });
  await expect(mandateSheet.getByLabel('Months of rent (rental)')).toHaveValue('1');
  await mandateSheet.getByRole('button', { name: 'Add mandate' }).click();
  await expect(page.getByText('Mandate added')).toBeVisible();

  const list = panel.getByTestId('mandate-list');
  await expect(list).toContainText('Exclusive');
  await expect(list).toContainText('1 month rent');
  await expect(list).toContainText('Active');

  // Survives a reload: panel is URL-synced and the row shows the mandate.
  await page.reload();
  await expect(page.getByRole('dialog', { name })).toBeVisible();
  await page.getByRole('dialog', { name }).getByRole('tab', { name: /Mandates/ }).click();
  await expect(page.getByTestId('mandate-list')).toContainText('Exclusive');
});
