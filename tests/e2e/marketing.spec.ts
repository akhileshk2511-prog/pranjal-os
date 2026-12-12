import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M11 lane B: a site visit marked done sends a Meta CAPI (mock) event, the ROI screen renders, a client answers
// an NPS survey, and a large budget request waits for a director. Needs the demo seed; cleans up after itself.

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

test.describe('M11 marketing loop', () => {
  test('visit done sends a Meta conversion with a dedupe id, shown in the delivery log', async ({ page }) => {
    test.setTimeout(60_000);
    const setup = await db(async (sql) => {
      const [lead] = await sql<{ id: string; code: string; contact_id: string; stage_id: string; status: string; visits_count: number }[]>`
        select l.id, l.code, l.contact_id, l.stage_id, l.status::text as status, l.visits_count from leads l join contacts c on c.id = l.contact_id join lead_sources s on s.id = l.source_id
        where l.deleted_at is null and l.status in ('new', 'open') and s.name = 'Meta lead ads' and not c.do_not_contact
          and (select cc.status::text from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'ads_matching' order by cc.captured_at desc limit 1) = 'granted'
          and coalesce((select cc.status::text from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'marketing' order by cc.captured_at desc limit 1), '') <> 'withdrawn'
        order by l.code limit 1`;
      if (!lead) throw new Error('No seeded Meta lead with ads consent');
      const [u] = await sql<{ id: string; organisation_id: string }[]>`select id, organisation_id from users where email = ${DEMO_USERS.director}`;
      const [v] = await sql<{ id: string }[]>`
        insert into visits (organisation_id, code, status, lead_id, contact_id, agent_user_id, scheduled_start, scheduled_end, check_in_at)
        values (${u!.organisation_id}, ${`SV-E2E-${Date.now().toString(36).toUpperCase()}`}, 'checked_in', ${lead.id}, ${lead.contact_id}, ${u!.id}, now() - interval '40 minutes', now() + interval '20 minutes', now() - interval '30 minutes')
        returning id`;
      return { lead, visitId: v!.id };
    });
    try {
      await login(page, DEMO_USERS.director);
      await page.goto(`/app/visits/${setup.visitId}`);
      const fb = page.getByTestId('visit-feedback').filter({ visible: true }).first();
      await expect(fb).toBeVisible();
      await fb.getByRole('radio', { name: 'Ready to negotiate' }).click();
      await page.getByTestId('submit-feedback').filter({ visible: true }).first().click();
      await expect(page.getByText('Feedback saved').first()).toBeVisible({ timeout: 10_000 });

      const eventId = `visit_done.${setup.visitId}`;
      await expect.poll(async () => db(async (sql) => (await sql<{ status: string }[]>`select status::text from conversion_events where external_event_id = ${eventId} and platform = 'meta'`)[0]?.status), { timeout: 20_000 }).toBe('sent');
      const [row] = await db((sql) => sql<{ p: string }[]>`select payload::text as p from conversion_events where external_event_id = ${eventId} and platform = 'meta'`);
      expect(row!.p).toContain('"event_name": "SiteVisit"');
      expect(row!.p).toContain('"action_source": "system_generated"');

      await page.goto('/app/marketing/conversions?status=sent');
      const log = page.getByTestId('conversions-table').filter({ visible: true }).first();
      await expect(log.locator(`tr[data-lead="${setup.lead.code}"][data-event="visit_done"]`).filter({ hasText: 'Meta CAPI' }).first()).toBeVisible();
      await expect(log.locator(`tr[data-lead="${setup.lead.code}"]`).first()).toContainText(eventId);
    } finally {
      await db(async (sql) => {
        const id = setup.visitId;
        await sql`delete from conversion_events where external_event_id = ${`visit_done.${id}`}`;
        await sql`delete from reminders where entity_id = ${id}`;
        await sql`delete from notifications where entity_id = ${id}`;
        await sql`delete from visit_feedback where visit_id = ${id}`;
        await sql`delete from visit_listings where visit_id = ${id}`;
        await sql`delete from activities where ref_id = ${id}`;
        await sql`delete from visits where id = ${id}`;
        await sql`delete from tasks where lead_id = ${setup.lead.id} and source = 'visit_followup' and created_at > now() - interval '1 hour'`;
        await sql`delete from activities where lead_id = ${setup.lead.id} and type = 'stage_change' and created_at > now() - interval '1 hour'`;
        await sql`delete from stage_history where lead_id = ${setup.lead.id} and created_at > now() - interval '1 hour'`;
        await sql`update leads set stage_id = ${setup.lead.stage_id}, status = ${setup.lead.status}, visits_count = ${setup.lead.visits_count} where id = ${setup.lead.id}`;
      });
    }
  });

  test('ROI screen: channels with spend, model switch, and a Meta spend pull', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    const t0 = Date.now();
    await page.goto('/app/marketing/roi');
    const channels = page.getByTestId('roi-channels').filter({ visible: true }).first();
    await expect(channels.locator('tr[data-row="meta"]')).toBeVisible();
    console.log(`[marketing e2e] ROI page ready in ${Date.now() - t0} ms`);
    await expect(channels.locator('tr[data-row="meta"]')).toContainText('₹');
    await page.getByTestId('model-switch').filter({ visible: true }).first().getByRole('link', { name: 'Last touch' }).click();
    await expect(page).toHaveURL(/model=last_touch/);
    await expect(page.getByTestId('model-switch').filter({ visible: true }).first().getByRole('link', { name: 'Last touch' })).toHaveAttribute('aria-current', 'page');
    await page.getByTestId('pull-meta').filter({ visible: true }).first().click();
    await expect(page.getByText(/Meta: \d+ days of spend/).first()).toBeVisible({ timeout: 10_000 });
  });

  test('NPS: the client answers from the link and the score shows up once', async ({ page, browser }) => {
    const token = `e2eNps${Date.now().toString(36)}abcdefgh`;
    const target = await db(async (sql) => {
      const [c] = await sql<{ id: string; organisation_id: string }[]>`select id, organisation_id from contacts where deleted_at is null and primary_phone is not null order by created_at limit 1`;
      await sql`insert into feedback_responses (organisation_id, kind, contact_id, token) values (${c!.organisation_id}, 'nps', ${c!.id}, ${token})`;
      return c!;
    });
    try {
      const client = await (await browser.newContext()).newPage();
      await client.goto(`/nps/${token}`);
      await client.locator('button[data-score="9"]').click();
      await client.getByRole('button', { name: 'Send' }).click();
      await expect(client.getByTestId('nps-thanks')).toBeVisible();
      await client.reload();
      await expect(client.getByTestId('nps-thanks')).toContainText('already have your answer');
      const [f] = await db((sql) => sql<{ score: number }[]>`select score from feedback_responses where token = ${token}`);
      expect(f!.score).toBe(9);
      await login(page, DEMO_USERS.director);
      await page.goto('/app/marketing/nps');
      await expect(page.getByTestId('nps-tiles').filter({ visible: true }).first()).toContainText('NPS');
    } finally {
      await db((sql) => sql`delete from feedback_responses where token = ${token} and contact_id = ${target.id}`);
    }
  });

  test('a ₹2,50,000 budget request waits for a director, who approves it', async ({ page, browser }) => {
    const why = `E2E budget ${Date.now()}`;
    try {
      await login(page, DEMO_USERS.manager);
      await page.goto('/app/marketing/budgets');
      const form = page.getByTestId('budget-form').filter({ visible: true }).first();
      await form.getByLabel('Amount (₹)').fill('2,50,000');
      await form.getByLabel('Why').fill(why);
      await form.getByRole('button', { name: 'Ask for budget' }).click();
      await expect(page.getByText('Sent to a director for approval').first()).toBeVisible();
      const mine = page.getByTestId('budgets-table').filter({ visible: true }).first().locator('tr', { hasText: why });
      await expect(mine).toContainText('₹2,50,000');
      await expect(mine.getByRole('button', { name: 'Approve' })).toHaveCount(0);

      const dirPage = await (await browser.newContext()).newPage();
      await login(dirPage, DEMO_USERS.director);
      await dirPage.goto('/app/marketing/budgets');
      const row = dirPage.getByTestId('budgets-table').filter({ visible: true }).first().locator('tr', { hasText: why });
      await row.getByRole('button', { name: 'Approve' }).click();
      await expect(row.locator('[data-status="approved"]')).toBeVisible();
    } finally {
      await db(async (sql) => {
        const ids = (await sql`select id from budget_requests where justification = ${why}`).map((r) => r.id as string);
        if (ids.length) {
          await sql`delete from budget_requests where id = any(${ids}::uuid[])`;
          await sql`delete from approval_requests where entity_id = any(${ids}::uuid[])`;
        }
      });
    }
  });
});
