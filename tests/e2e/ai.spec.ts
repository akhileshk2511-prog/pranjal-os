import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M15 lane A, offline AI only: lead summary saved with a task, call transcript and insight with the requirement
// applied to the lead, and listing copy in Hindi and English. Restores what it changes.

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

const startedAt = new Date();

test.afterAll(async () => {
  await db(async (sql) => {
    await sql`delete from tasks where source = 'ai' and created_at >= ${startedAt}`;
    await sql`delete from ai_outputs where created_at >= ${startedAt} and kind in ('lead_summary', 'call_summary', 'requirement_extract', 'qa_score', 'listing_copy')`;
  });
});

test('director summarises a lead and saves it with a next-step task', async ({ page }) => {
  const lead = await db(async (sql) => {
    const [l] = await sql<{ id: string; code: string; summary: string | null; next_best_action: string | null }[]>`
      select id, code, summary, next_best_action from leads where deleted_at is null and status in ('new', 'open') order by code limit 1`;
    return l!;
  });
  try {
    await login(page, DEMO_USERS.director);
    await page.goto(`/app/leads/${lead.code}`);
    const card = page.getByTestId('ai-summary').filter({ visible: true }).first();
    await expect(card).toBeVisible({ timeout: 20_000 });
    await card.getByTestId('ai-summary-run').click();
    await expect(card.getByTestId('ai-next-action')).toContainText('Next:', { timeout: 15_000 });
    await card.getByTestId('ai-summary-accept').click();
    await expect(page.getByText(/Summary saved/).first()).toBeVisible();
    const after = await db((sql) => sql<{ summary: string | null; tasks: number }[]>`
      select l.summary, (select count(*)::int from tasks t where t.lead_id = l.id and t.source = 'ai' and t.created_at >= ${startedAt}) as tasks from leads l where l.id = ${lead.id}`);
    expect(after[0]!.summary?.length).toBeGreaterThan(10);
    expect(after[0]!.tasks).toBe(1);
  } finally {
    await db((sql) => sql`update leads set summary = ${lead.summary}, next_best_action = ${lead.next_best_action} where id = ${lead.id}`);
  }
});

test('call review: transcribe, read the insight and apply the stated requirement to the lead', async ({ page }) => {
  const call = await db(async (sql) => {
    const [c] = await sql<{ id: string; lead_id: string; bhk_min: number | null; bhk_max: number | null; budget: string | null; rent: string | null }[]>`
      select c.id, c.lead_id, l.bhk_min, l.bhk_max, l.budget_max_paise::text as budget, l.rent_max_paise::text as rent
      from calls c join leads l on l.id = c.lead_id where c.talk_seconds > 0 and l.deleted_at is null order by c.started_at desc nulls last limit 1`;
    return c!;
  });
  try {
    await login(page, DEMO_USERS.director);
    await page.goto(`/app/calls/qa/${call.id}`);
    const panel = page.getByTestId('call-insight').filter({ visible: true }).first();
    await expect(panel).toBeVisible({ timeout: 20_000 });
    await panel.getByTestId('call-insight-run').click();
    await expect(panel.getByTestId('call-insight-summary')).toContainText(/client wants/i, { timeout: 15_000 });
    await expect(panel.getByTestId('call-insight-qa')).toContainText('/ 10');
    await expect(panel.getByTestId('call-insight-suggestion')).toBeVisible();
    await panel.getByTestId('call-insight-apply').click();
    await expect(panel.getByText('Applied to the lead')).toBeVisible();
  } finally {
    await db((sql) => sql`update leads set bhk_min = ${call.bhk_min}, bhk_max = ${call.bhk_max}, budget_max_paise = ${call.budget}, rent_max_paise = ${call.rent} where id = ${call.lead_id}`);
  }
});

test('listing writer: Hindi copy to copy, English copy into the form', async ({ page }) => {
  const listing = await db(async (sql) => {
    const [l] = await sql<{ id: string; title: string; title_is_ai: boolean; description: string | null; highlights: string[] }[]>`
      select id, title, title_is_ai, description, highlights from listings where deleted_at is null and listing_type = 'rent' and status = 'available' order by code limit 1`;
    return l!;
  });
  try {
    await login(page, DEMO_USERS.director);
    await page.goto(`/app/listings/${listing.id}`);
    const writer = page.getByTestId('listing-writer').filter({ visible: true }).first();
    await writer.scrollIntoViewIfNeeded({ timeout: 20_000 });
    await writer.getByLabel('Language for AI copy').selectOption('hi');
    await writer.getByTestId('listing-writer-run').click();
    const draft = writer.getByTestId('listing-writer-draft');
    await expect(draft).toHaveAttribute('lang', 'hi', { timeout: 15_000 });
    await expect(draft).toContainText('किराए');
    await expect(writer.getByTestId('listing-writer-use')).toHaveCount(0);

    await writer.getByLabel('Language for AI copy').selectOption('en');
    await writer.getByTestId('listing-writer-run').click();
    await expect(draft).toHaveAttribute('lang', 'en');
    const title = (await draft.locator('p').first().textContent())!;
    await writer.getByTestId('listing-writer-use').click();
    await expect(page.locator('#f-title').filter({ visible: true }).first()).toHaveValue(title);
    await expect(page.locator('#f-description').filter({ visible: true }).first()).toHaveValue(/for rent in/);
  } finally {
    await db((sql) => sql`update listings set title = ${listing.title}, title_is_ai = ${listing.title_is_ai}, description = ${listing.description}, highlights = ${listing.highlights} where id = ${listing.id}`);
  }
});
