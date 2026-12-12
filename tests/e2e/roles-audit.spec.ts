import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

test.describe.configure({ mode: 'serial' });

test('director changes the agent role, and the audit log records the permission change', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await page.goto('/app/settings/roles');
  await page.getByRole('link', { name: /^Agent\s+System/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Agent' })).toBeVisible();

  const exportCell = page.getByTestId('perm-leads-export');
  const save = async () => {
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Saved 1 change to Agent').last()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeHidden();
  };
  // Start from the seed default (denied) even if an earlier run left it granted.
  if ((await exportCell.inputValue()) !== 'none') {
    await exportCell.selectOption('none');
    await save();
  }
  // Grant leads export, save, then deny it again, save. Leaves the seed default (denied) in place.
  await exportCell.selectOption('own');
  await save();
  await expect(exportCell).toHaveValue('own');

  await exportCell.selectOption('none');
  await save();
  await page.reload();
  await expect(page.getByTestId('perm-leads-export')).toHaveValue('none');

  await page.goto('/app/settings/audit');
  // Retry until hydrated: a select changed before hydration is reset by React.
  await expect(async () => {
    await page.getByLabel('Filter by action').selectOption('permission_change');
    await expect(page.getByRole('button', { name: /Action: Permission change/ })).toBeVisible({ timeout: 1000 });
  }).toPass();
  const first = page.getByTestId('audit-row').first();
  await expect(first).toContainText('Updated Agent');
  await first.click();
  const panel = page.getByRole('dialog');
  await expect(panel).toContainText('leads.export');
  await expect(panel.locator('pre').filter({ hasText: /^none$/ })).toBeVisible();
  await expect(panel).toContainText('Meghna Gupta');
  await page.keyboard.press('Escape');

  // Export is itself audited.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/^audit-log-.*\.csv$/);
  await expect(async () => {
    await page.getByLabel('Filter by action').selectOption('export');
    await expect(page.getByTestId('audit-row').first()).toContainText(/Exported \d+ audit rows/, { timeout: 1000 });
  }).toPass();
});

test('director remotely signs out an agent session', async ({ browser }) => {
  const agentCtx = await browser.newContext();
  const agent = await agentCtx.newPage();
  await login(agent, DEMO_USERS.agent);

  const dirCtx = await browser.newContext();
  const director = await dirCtx.newPage();
  await login(director, DEMO_USERS.director);
  await director.goto('/app/settings/security');
  const card = director.getByTestId('user-sessions').filter({ hasText: DEMO_USERS.agent });
  await expect(card.getByTestId('session-row').first()).toBeVisible();
  // Sign out every device the agent is on (earlier runs may have left sessions behind).
  for (let i = 0; i < 60 && (await card.getByTestId('session-row').count()) > 0; i++) {
    const n = await card.getByTestId('session-row').count();
    await card.getByRole('button', { name: /^Sign out/ }).first().click();
    await expect(director.getByText(/Signed out .* on that device/).first()).toBeVisible();
    await expect(card.getByTestId('session-row')).toHaveCount(n - 1);
  }
  // "Only people signed in" is on by default, so the agent drops off the list; turn it off to see them.
  await expect(card).toHaveCount(0);
  await director.getByLabel('Only people signed in').uncheck();
  await expect(card).toContainText('Not signed in anywhere.');

  // The agent's next navigation lands on the login page.
  await agent.goto('/app');
  await expect(agent).toHaveURL(/\/login/);

  await agentCtx.close();
  await dirCtx.close();
});
