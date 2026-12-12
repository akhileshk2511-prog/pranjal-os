import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M8 visits: book from the lead record in exactly two clicks (open, confirm), then check in and give feedback on
// the visit page, and the client's /v/{token} link shows the booking. Needs the demo seed. Cleans up after itself.

type Lead = { id: string; code: string; stage_id: string };

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

async function pickLead(): Promise<Lead> {
  return db(async (sql) => {
    const [row] = await sql<Lead[]>`
      select l.id, l.code, l.stage_id from leads l join stages s on s.id = l.stage_id join users u on u.id = l.owner_user_id
      where l.deleted_at is null and l.status in ('new','open') and s.key in ('new','contacted','qualified') and u.email = 'asha@example.com'
        and not exists (select 1 from visits v where v.lead_id = l.id)
      order by l.code limit 1`;
    if (!row) throw new Error('No seeded lead for asha without visits');
    return row;
  });
}

async function cleanup(lead: Lead): Promise<void> {
  await db(async (sql) => {
    const ids = (await sql`select id from visits where lead_id = ${lead.id}`).map((r) => r.id as string);
    if (ids.length) {
      await sql`delete from reminders where entity_id = any(${ids}::uuid[])`;
      await sql`delete from notifications where entity_id = any(${ids}::uuid[])`;
      await sql`delete from visit_feedback where visit_id = any(${ids}::uuid[])`;
      await sql`delete from visit_listings where visit_id = any(${ids}::uuid[])`;
      await sql`delete from activities where ref_id = any(${ids}::uuid[])`;
      await sql`delete from visits where id = any(${ids}::uuid[])`;
    }
    await sql`delete from tasks where lead_id = ${lead.id} and source = 'visit_followup'`;
    await sql`delete from activities where lead_id = ${lead.id} and type = 'stage_change' and created_at > now() - interval '1 hour'`;
    await sql`delete from stage_history where lead_id = ${lead.id} and created_at > now() - interval '1 hour'`;
    await sql`update leads set stage_id = ${lead.stage_id}, status = 'open', visits_count = greatest(visits_count - 1, 0) where id = ${lead.id}`;
  });
}

test.describe('M8 site visits', () => {
  test('two clicks from the lead record to a confirmed visit, then check in and feedback', async ({ page, context }) => {
    const lead = await pickLead();
    try {
      await login(page, DEMO_USERS.agent);
      await page.goto(`/app/leads/${lead.code}`);
      const record = page.getByTestId('lead-record').filter({ visible: true }).first();
      await expect(record).toBeVisible({ timeout: 15_000 });

      // Count every real click from here on.
      await page.evaluate(() => {
        (window as unknown as { __clicks: number }).__clicks = 0;
        document.addEventListener('click', (e) => { if (e.isTrusted) (window as unknown as { __clicks: number }).__clicks++; }, true);
      });

      await record.getByTestId('qa-visit').click(); // click 1
      const confirm = page.getByTestId('confirm-visit');
      await expect(confirm).toBeEnabled({ timeout: 10_000 });
      await expect(page.getByRole('radio', { checked: true }).first()).toBeVisible();
      await confirm.click(); // click 2
      await expect(page.getByText(/Visit booked for /).first()).toBeVisible({ timeout: 10_000 });
      expect(await page.evaluate(() => (window as unknown as { __clicks: number }).__clicks)).toBe(2);

      const visit = await db(async (sql) => (await sql<{ id: string; reschedule_token: string; status: string }[]>`select id, reschedule_token, status from visits where lead_id = ${lead.id}`)[0]);
      expect(visit?.status).toBe('scheduled');
      await expect(record.getByText(/Site visit booked/).first()).toBeVisible();

      // Client's link (no login)
      const client = await context.browser()!.newContext({ locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
      const cp = await client.newPage();
      await cp.goto(`/v/${visit!.reschedule_token}`);
      await expect(cp.getByTestId('visit-when')).toBeVisible();
      await expect(cp.getByRole('button', { name: 'Pick another time' })).toBeVisible();
      await client.close();

      // Field: check in (location denied is fine), then feedback closes the visit and moves the stage.
      await context.grantPermissions([]);
      await page.goto(`/app/visits/${visit!.id}`);
      await page.getByTestId('check-in').click();
      await expect(page.getByText(/Checked in/).first()).toBeVisible({ timeout: 15_000 });
      const fb = page.getByTestId('visit-feedback');
      await expect(fb).toBeVisible();
      await fb.getByRole('radio', { name: 'Ready to negotiate' }).click();
      await page.getByTestId('submit-feedback').click();
      await expect(page.getByText('Feedback saved')).toBeVisible({ timeout: 10_000 });
      const stage = await db(async (sql) => (await sql<{ key: string }[]>`select s.key from leads l join stages s on s.id = l.stage_id where l.id = ${lead.id}`)[0]!.key);
      expect(stage).toBe('visit_done');
    } finally {
      await cleanup(lead);
    }
  });

  test('visits agenda and day route render', async ({ page }) => {
    await login(page, DEMO_USERS.agent);
    await page.goto('/app/visits');
    await expect(page.getByRole('heading', { name: 'Site visits' })).toBeVisible();
    await expect(page.getByTestId('visits-agenda')).toBeVisible();
    await page.goto('/app/visits/route');
    await expect(page.getByRole('heading', { name: 'Visit route' })).toBeVisible();
    await expect(page.getByTestId('day-route')).toBeVisible();
  });
});
