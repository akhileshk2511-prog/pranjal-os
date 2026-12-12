// Staff pages that used to be placeholders: channel partners, co-brokers, reviews, market insights and help.
// Read only against seeded fake data.
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

const v = <T extends import('@playwright/test').Locator>(l: T) => l.filter({ visible: true }).first();

test.beforeEach(async ({ page }) => {
  await login(page, DEMO_USERS.director);
});

test('channel partners list opens a partner with registrations', async ({ page }) => {
  await page.goto('/app/partners/channel');
  await expect(v(page.getByTestId('partner-tiles'))).toBeVisible();
  const row = v(page.getByTestId('partner-row').filter({ hasText: 'Demo Realty Partners (demo)' }));
  await expect(row).toBeVisible();
  await row.getByRole('link').first().click();
  await expect(page).toHaveURL(/\/app\/partners\/channel\/[0-9a-f-]{36}$/);
  await expect(v(page.getByTestId('partner-detail'))).toBeVisible();
  await expect(v(page.getByTestId('partner-registrations'))).toBeVisible();
  await expect(page.getByText(/arrives in/i)).toHaveCount(0);
});

test('co-brokers list shows the seeded co-broker', async ({ page }) => {
  await page.goto('/app/partners/co-brokers');
  await expect(v(page.getByTestId('partner-row').filter({ hasText: 'Demo Co-Broker Desk (demo)' }))).toBeVisible();
});

test('reviews shows NPS tiles, the monthly trend and feedback', async ({ page }) => {
  await page.goto('/app/reviews');
  await expect(v(page.getByTestId('review-tiles'))).toBeVisible();
  await expect(v(page.getByTestId('nps-trend'))).toBeVisible();
  await expect(v(page.getByTestId('review-comments'))).toBeVisible();
});

test('insights lists micro-markets and narrows to one', async ({ page }) => {
  await page.goto('/app/insights');
  await expect(v(page.getByTestId('insight-tiles'))).toBeVisible();
  await expect(page.getByText(/our own listings/i).first()).toBeVisible();
  const row = v(page.getByTestId('insight-market-row'));
  await expect(row).toBeVisible();
  await row.getByRole('link').first().click();
  await expect(page).toHaveURL(/[?&]market=/);
  await expect(v(page.getByTestId('insight-trend'))).toBeVisible();
});

test('help shows how-tos, quick actions and shortcuts', async ({ page }) => {
  await page.goto('/app/help');
  await expect(v(page.getByTestId('help-howtos'))).toBeVisible();
  await expect(v(page.getByTestId('help-actions'))).toBeVisible();
  await expect(v(page.getByTestId('help-shortcuts')).getByText('Command palette')).toBeVisible();
});
