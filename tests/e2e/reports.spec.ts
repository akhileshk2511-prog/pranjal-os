import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M14 lane D: report catalogue, a prebuilt report with chart and totals, audited CSV and Excel exports, scope for
// an agent, the custom builder, and a schedule sent to the dev mailbox. Cleans up what it creates.

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

const stamp = Date.now().toString(36);

test.describe('M14 reports', () => {
  test.afterAll(async () => {
    await db(async (sql) => {
      await sql`delete from report_schedules where report_id in (select id from reports where name like ${`E2E ${stamp}%`})`;
      await sql`delete from report_schedules where created_by = (select id from users where email = ${DEMO_USERS.director}) and report_id in (select id from reports where key = 'calls_by_agent')`;
      await sql`delete from reports where name like ${`E2E ${stamp}%`}`;
    });
  });

  test('director finds a report, reads chart and totals, and exports CSV and Excel with an audit entry', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    await page.goto('/app/reports');
    const cards = page.getByTestId('report-card').filter({ visible: true });
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThanOrEqual(30);
    await page.getByTestId('report-search').filter({ visible: true }).fill('funnel');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Pipeline funnel');

    const t0 = Date.now();
    await page.goto('/app/reports/leads_by_source?preset=fy');
    const table = page.getByTestId('report-table').filter({ visible: true }).first();
    await expect(table).toBeVisible();
    const loadMs = Date.now() - t0;
    expect(await table.getByTestId('report-row').count()).toBeGreaterThan(1);
    await expect(page.getByTestId('report-totals').filter({ visible: true }).first()).toContainText('Total');
    await expect(page.getByTestId('report-chart').filter({ visible: true }).first()).toBeVisible();
    const ms = Number((await page.getByTestId('report-meta').filter({ visible: true }).first().innerText()).match(/in ([\d,]+) ms/)![1]!.replace(/,/g, ''));
    console.log(`[reports e2e] leads by source: query ${ms} ms, page ${loadMs} ms`);
    expect(ms).toBeLessThan(1000);

    // Period switch keeps the report and changes the URL.
    await page.getByRole('link', { name: '90 days', exact: true }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/preset=90d/);
    await expect(page.getByTestId('report-period').filter({ visible: true }).first()).toBeVisible();

    const csvHref = await page.getByTestId('export-csv').filter({ visible: true }).first().getAttribute('href');
    const csv = await page.request.get(csvHref!);
    expect(csv.status()).toBe(200);
    expect(csv.headers()['content-type']).toContain('text/csv');
    expect(csv.headers()['content-disposition']).toMatch(/leads-by-source-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv/);
    const text = await csv.text();
    expect(text.replace(/^﻿/, '').split(/\r\n/)[0]).toBe('Source,Leads,Hot,Visited,Won,Lost or junk,Conversion');
    const xlsx = await page.request.get((await page.getByTestId('export-xlsx').filter({ visible: true }).first().getAttribute('href'))!);
    expect(xlsx.status()).toBe(200);
    expect((await xlsx.body()).subarray(0, 2).toString()).toBe('PK');
    const audits = await db((sql) => sql`
      select summary from audit_logs where action = 'export' and entity_type = 'reports' and actor_id = (select id from users where email = ${DEMO_USERS.director})
        and created_at > now() - interval '2 minutes' and summary like 'Exported Leads by source%'`);
    expect(audits.length).toBeGreaterThanOrEqual(2);
  });

  test('an agent sees only reports they may open, with no exports and no money reports', async ({ page }) => {
    await login(page, DEMO_USERS.agent);
    await page.goto('/app/reports');
    await expect(page.getByTestId('report-card').filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator('[data-testid="report-card"][data-key="payments_by_mode"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="report-card"][data-key="leads_by_source"]').filter({ visible: true })).toHaveCount(1);
    await page.goto('/app/reports/leads_by_source?preset=fy');
    await expect(page.getByTestId('report-controls').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByTestId('export-csv')).toHaveCount(0);
    const res = await page.request.get('/app/reports/export?key=leads_by_source&format=csv');
    expect(res.status()).toBe(403);
    // Not found (the status is 200 once the shell has streamed, so check the page instead).
    await page.goto('/app/reports/payments_by_mode');
    await expect(page.getByText(/not found|could not be found/i).first()).toBeVisible();
    await expect(page.getByTestId('report-table')).toHaveCount(0);
  });

  test('director builds, previews and saves a custom report', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    await page.goto('/app/reports/custom');
    const b = page.getByTestId('builder').filter({ visible: true }).first();
    await expect(b).toBeVisible();
    await b.getByTestId('builder-object').selectOption('leads');
    await b.getByTestId('dim-source').click();
    await b.getByTestId('dim-agent').click(); // agent was the default grouping; leave source only
    await b.getByTestId('measure-won').click();
    await b.getByTestId('builder-preview').click();
    const result = page.getByTestId('builder-result').filter({ visible: true }).first();
    await expect(result.getByTestId('report-table')).toBeVisible();
    await expect(result.locator('thead')).toContainText('Source');
    await expect(result.locator('thead')).toContainText('Won');
    await b.getByTestId('builder-name').fill(`E2E ${stamp} leads by source`);
    await b.getByTestId('builder-save').click();
    await expect(page).toHaveURL(/\/app\/reports\/saved\//);
    await expect(page.getByRole('heading', { name: `E2E ${stamp} leads by source` }).filter({ visible: true })).toBeVisible();
    await expect(page.getByTestId('report-table').filter({ visible: true }).first()).toBeVisible();
    await page.goto('/app/reports');
    await expect(page.getByTestId('saved-reports').filter({ visible: true }).first()).toContainText(`E2E ${stamp} leads by source`);
  });

  test('director schedules a report and sends it now to the dev mailbox', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    await page.goto('/app/reports/calls_by_agent');
    await page.getByTestId('open-schedule').filter({ visible: true }).first().click();
    await page.getByTestId('schedule-frequency').selectOption('daily');
    await page.getByTestId('save-schedule').click();
    await expect(page.getByText('Calls by agent is scheduled').first()).toBeVisible();
    await page.goto('/app/reports/schedules');
    const row = page.getByTestId('schedule-row').filter({ visible: true }).filter({ hasText: 'Calls by agent' }).first();
    await expect(row).toContainText('Every day at 9:00 AM');
    await row.getByTestId('send-now').click();
    await expect(page.getByText('Sent', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await expect(row).toContainText('Last sent:');
    await expect(row).not.toContainText('Last sent: Not yet');
    await page.goto('/app/dev/mailbox');
    await expect(page.getByText(/Calls by agent: /).first()).toBeVisible();
  });
});
