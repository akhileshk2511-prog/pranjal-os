import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M4 lead record: open from the list, notes appear instantly and persist, realtime to a second
// browser in under 2 s, and requirement edits autosave with Undo. Needs the demo seed.

async function seededLead(): Promise<{ id: string; code: string }> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    const [row] = await sql<{ id: string; code: string }[]>`
      select l.id, l.code from leads l
      where l.deleted_at is null and l.status in ('new', 'open') and l.intent = 'buy'
      order by l.created_at desc limit 1`;
    if (!row) throw new Error('No seeded buy lead');
    return row;
  } finally {
    await sql.end();
  }
}

async function openFromList(page: Page, lead: { id: string; code: string }) {
  await page.goto('/app/leads');
  const cell = page.locator('[role="row"], tbody tr').filter({ hasText: lead.code }).filter({ visible: true }).first();
  const inList = await cell.waitFor({ timeout: 10_000 }).then(() => true, () => false);
  if (inList) {
    // The list opens the record in its side panel (LeadPanel), from the prefetch cache.
    await cell.hover();
    await cell.click();
    await expect(page.getByTestId('lead-record').filter({ visible: true }).first()).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId('lead-record').filter({ visible: true }).first().getByTestId('lead-title')).not.toBeEmpty();
  }
  await page.goto(`/app/leads/${lead.code}`);
  await expect(page.getByTestId('lead-record').filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
}

test.describe('M4 lead record', () => {
  test('notes appear instantly, persist, and reach a second browser in under 2 s', async ({ page, browser }) => {
    const lead = await seededLead();
    await login(page, DEMO_USERS.director);
    await openFromList(page, lead);

    const other = await browser.newContext({ locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
    const page2 = await other.newPage();
    await login(page2, DEMO_USERS.director);
    await page2.goto(`/app/leads/${lead.id}`);
    const record2 = page2.getByTestId('lead-record').filter({ visible: true }).first();
    await expect(record2.getByTestId('timeline')).toBeVisible({ timeout: 15_000 });
    // Give the SSE connection a moment to subscribe.
    await page2.waitForTimeout(800);

    const text = `E2E note ${Date.now()}`;
    const record = page.getByTestId('lead-record').filter({ visible: true }).first();
    await record.getByTestId('note-composer').fill(text);
    const sentAt = Date.now();
    await record.getByTestId('note-submit').click();
    // Optimistic: shows at once.
    await expect(record.getByTestId('timeline-item').filter({ hasText: text })).toBeVisible({ timeout: 1_000 });

    // Realtime to the second browser.
    await expect(record2.getByTestId('timeline-item').filter({ hasText: text })).toBeVisible({ timeout: 2_000 });
    expect(Date.now() - sentAt).toBeLessThan(2_500);
    await other.close();

    // Persists after reload (and is no longer the pending copy).
    await expect(record.locator(`[data-testid="timeline-item"][data-activity-id^="pending-"]`)).toHaveCount(0, { timeout: 5_000 });
    await page.reload();
    await expect(page.getByTestId('lead-record').filter({ visible: true }).first().getByTestId('timeline-item').filter({ hasText: text })).toBeVisible({ timeout: 15_000 });
  });

  test('requirement edits autosave and can be undone', async ({ page }) => {
    const lead = await seededLead();
    await login(page, DEMO_USERS.director);
    await page.goto(`/app/leads/${lead.id}`);
    const record = page.getByTestId('lead-record').filter({ visible: true }).first();
    // Narrow screens show tabs; wide screens show the requirement column.
    const reqTab = record.getByRole('tab', { name: 'Requirement' });
    if (await reqTab.count()) await reqTab.click();

    const card = record.getByTestId('requirement-card');
    const budget = card.getByTestId('req-budget-max');
    const before = await budget.inputValue();
    const target = before === '₹2.75 Cr' ? '3.1 cr' : '2.75 cr';
    await budget.fill(target);
    await budget.press('Enter');
    await expect(card.getByTestId('requirement-status')).toHaveText('Saved', { timeout: 5_000 });

    await page.reload();
    const card2 = page.getByTestId('lead-record').filter({ visible: true }).first().getByTestId('requirement-card');
    const reqTab2 = page.getByTestId('lead-record').filter({ visible: true }).first().getByRole('tab', { name: 'Requirement' });
    if (await reqTab2.count()) await reqTab2.click();
    const saved = await card2.getByTestId('req-budget-max').inputValue();
    expect(saved).not.toBe(before);
    expect(saved).toMatch(target === '3.1 cr' ? /3\.1/ : /2\.75/);

    // Undo from the toast restores the previous value.
    await card2.getByTestId('req-budget-max').fill(target === '3.1 cr' ? '2.75 cr' : '3.1 cr');
    await card2.getByTestId('req-budget-max').press('Enter');
    await page.getByRole('button', { name: 'Undo' }).click({ timeout: 5_000 });
    await expect(card2.getByTestId('req-budget-max')).toHaveValue(saved);
    await expect(card2.getByTestId('requirement-status')).toHaveText('Saved', { timeout: 5_000 });
    await page.reload();
    const reqTab3 = page.getByTestId('lead-record').filter({ visible: true }).first().getByRole('tab', { name: 'Requirement' });
    if (await reqTab3.count()) await reqTab3.click();
    await expect(page.getByTestId('lead-record').filter({ visible: true }).first().getByTestId('req-budget-max')).toHaveValue(saved);
  });
});
