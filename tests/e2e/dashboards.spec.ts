import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M14 lane C: role dashboards. The director dashboard renders in under 1 s, tiles drill into lists, directors switch
// dashboards and periods, and other roles land on their own dashboard. Needs the demo seed. Read only.

test.describe('M14 dashboards', () => {
  test('director dashboard paints in under 1 s, with tiles, change figures and a drill-down', async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, DEMO_USERS.director);
    // Warm the route once (dev compiles on first hit), then time a real navigation.
    await page.goto('/app/dashboard');
    await expect(page.getByTestId('dashboard').filter({ visible: true })).toBeVisible({ timeout: 60_000 });

    const timings: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      await page.goto('/app/dashboard?period=30d');
      await expect(page.getByTestId('dashboard').filter({ visible: true }).getByTestId('dash-tile').first()).toBeVisible();
      timings.push(Date.now() - t0);
    }
    const best = Math.min(...timings);
    console.log(`[dashboards e2e] director dashboard ready in ${timings.join(', ')} ms`);
    expect(best).toBeLessThan(1000);

    const grid = page.getByTestId('dashboard').filter({ visible: true });
    await expect(grid).toHaveAttribute('data-dashboard', 'director');
    const serverMs = Number(await grid.getAttribute('data-ms'));
    expect(serverMs).toBeLessThan(500);
    await expect(page.getByTestId('dash-freshness').filter({ visible: true })).toContainText('Numbers updated');

    const leads = grid.locator('[data-tile="leads_new"]');
    await expect(leads.getByTestId('tile-value')).toHaveText(/^[\d,]+$/);
    await expect(leads.getByTestId('tile-change')).toContainText('vs previous 30 days');
    await expect(grid.locator('[data-tile="pipeline_funnel"]').getByTestId('tile-bars')).toBeVisible();
    await expect(grid.locator('[data-tile="leads_by_source"] li').first()).toBeVisible();
    await expect(grid.locator('[data-tile="deal_value"]').getByTestId('tile-value')).toContainText('₹');

    // Drill-down: the list behind "New leads" opens a lead.
    await leads.getByTestId('tile-drill').click();
    await expect(page).toHaveURL(/\/app\/dashboard\/drill\/leads_new\?period=30d/);
    const table = page.getByTestId('drill-table').filter({ visible: true });
    await expect(table.locator('tbody tr').first()).toBeVisible();
    await table.locator('tbody tr').first().getByRole('link').click();
    await expect(page).toHaveURL(/\/app\/leads\/L-/);
  });

  test('director switches dashboard and period; refresh keeps numbers', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    await page.goto('/app/dashboard');
    const sw = page.getByTestId('dash-switch').filter({ visible: true });
    await sw.getByRole('link', { name: 'Accounts' }).click();
    await expect(page).toHaveURL(/view=accounts/);
    const grid = page.getByTestId('dashboard').filter({ visible: true });
    await expect(grid).toHaveAttribute('data-dashboard', 'accounts');
    await expect(grid.locator('[data-tile="collections"]')).toBeVisible();
    await expect(grid.locator('[data-tile="commission_pipeline"]')).toBeVisible();

    await page.getByTestId('dash-period').filter({ visible: true }).getByRole('link', { name: 'This financial year' }).click();
    await expect(page).toHaveURL(/view=accounts&period=fy/);
    await expect(page.getByTestId('dashboard').filter({ visible: true }).locator('[data-tile="collections"]').getByTestId('tile-change')).toContainText('vs previous');

    await page.getByTestId('dash-refresh').filter({ visible: true }).click();
    await expect(page.getByTestId('dash-freshness').filter({ visible: true })).toContainText(/Numbers updated (just now|\d+ min ago)/);
    await expect(page.getByTestId('dashboard').filter({ visible: true })).toHaveAttribute('data-dashboard', 'accounts');
  });

  test('agent lands on the agent dashboard, cannot switch, and sees no money tiles', async ({ page }) => {
    await login(page, DEMO_USERS.agent);
    await page.goto('/app/dashboard?view=director');
    const grid = page.getByTestId('dashboard').filter({ visible: true });
    await expect(grid).toHaveAttribute('data-dashboard', 'agent');
    await expect(page.getByTestId('dash-switch')).toHaveCount(0);
    await expect(grid.locator('[data-tile="visits_today"]')).toBeVisible();
    await expect(grid.locator('[data-tile="collections"]')).toHaveCount(0);
    // The old nav address redirects.
    await page.goto('/app/dashboards');
    await expect(page).toHaveURL(/\/app\/dashboard$/);
  });

  test('manager sees the team dashboard', async ({ page }) => {
    await login(page, DEMO_USERS.manager);
    await page.goto('/app/dashboard');
    const grid = page.getByTestId('dashboard').filter({ visible: true });
    await expect(grid).toHaveAttribute('data-dashboard', 'manager');
    await expect(grid.locator('[data-tile="leaderboard_visits"]')).toBeVisible();
  });
});
