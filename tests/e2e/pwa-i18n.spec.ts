// M16 lane C: installable admin app, offline visit feedback, and Hindi and Marathi.
//   1. The app manifest, icons, service worker and offline page are served.
//   2. Visit feedback given with no signal is kept on the phone and sent when the network is back.
//   3. The admin nav follows the user's language (Hindi, Marathi).
//   4. The door QR check-in switches to Hindi and Marathi, and the consent is recorded in the language shown.
import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

type Lead = { id: string; code: string; stage_id: string };

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

test('manifest, icons, service worker and offline page are served', async ({ request }) => {
  const m = await request.get('/app.webmanifest');
  expect(m.status()).toBe(200);
  const manifest = (await m.json()) as { start_url: string; scope: string; icons: { src: string; sizes: string; purpose: string }[] };
  expect(manifest.start_url).toBe('/app');
  expect(manifest.scope).toBe('/app');
  expect(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
  for (const i of manifest.icons) expect((await request.get(i.src)).status()).toBe(200);
  const sw = await request.get('/app-sw.js');
  expect(sw.status()).toBe(200);
  expect(await sw.text()).toContain('/app-offline.html');
  expect((await request.get('/app-offline.html')).status()).toBe(200);
});

test('visit feedback given offline is saved on the phone and sent when back online', async ({ page, context }) => {
  test.setTimeout(90_000);
  const started = new Date();
  const lead = await db(async (sql) => {
    const [row] = await sql<Lead[]>`
      select l.id, l.code, l.stage_id from leads l join stages s on s.id = l.stage_id join users u on u.id = l.owner_user_id
      where l.deleted_at is null and l.status in ('new','open') and s.key in ('new','contacted','qualified') and u.email = 'asha@example.com'
        and not exists (select 1 from visits v where v.lead_id = l.id)
      order by l.code desc limit 1`;
    if (!row) throw new Error('No seeded lead for asha without visits');
    return row;
  });
  try {
    await login(page, DEMO_USERS.agent);
    await page.goto(`/app/leads/${lead.code}`);
    const record = page.getByTestId('lead-record').filter({ visible: true }).first();
    await expect(record).toBeVisible({ timeout: 15_000 });
    await record.getByTestId('qa-visit').click();
    await expect(page.getByTestId('confirm-visit')).toBeEnabled({ timeout: 10_000 });
    await page.getByTestId('confirm-visit').click();
    await expect(page.getByText(/Visit booked for /).first()).toBeVisible({ timeout: 10_000 });
    const visitId = await db(async (sql) => (await sql<{ id: string }[]>`select id from visits where lead_id = ${lead.id}`)[0]!.id);

    await context.grantPermissions([]);
    await page.goto(`/app/visits/${visitId}`);
    await page.getByTestId('check-in').filter({ visible: true }).first().click();
    await expect(page.getByText(/Checked in/).first()).toBeVisible({ timeout: 15_000 });

    // Lift or basement: no signal.
    await context.setOffline(true);
    await expect(page.getByTestId('offline-banner')).toBeVisible();
    const fb = page.getByTestId('visit-feedback').filter({ visible: true }).first();
    await fb.getByRole('radio', { name: 'Ready to negotiate' }).click();
    await page.getByTestId('submit-feedback').filter({ visible: true }).first().click();
    await expect(page.getByText(/Feedback saved on this phone/).first()).toBeVisible({ timeout: 5_000 });
    expect(await db(async (sql) => (await sql`select 1 from visit_feedback where visit_id = ${visitId}`).length)).toBe(0);

    // Signal is back: the shell sends it without the agent doing anything.
    await context.setOffline(false);
    await expect(page.getByTestId('offline-banner')).toBeHidden();
    await expect
      .poll(async () => db(async (sql) => (await sql<{ status: string }[]>`select status::text from visits where id = ${visitId}`)[0]?.status), { timeout: 20_000 })
      .toBe('completed');
    expect(await db(async (sql) => (await sql`select 1 from visit_feedback where visit_id = ${visitId}`).length)).toBeGreaterThan(0);
    expect(await page.evaluate(() => localStorage.getItem('pos.visits.queue.v1'))).toBe('[]');
  } finally {
    await context.setOffline(false);
    await db(async (sql) => {
      const ids = (await sql`select id from visits where lead_id = ${lead.id}`).map((r) => r.id as string);
      if (ids.length) {
        await sql`delete from reminders where entity_id = any(${ids}::uuid[])`;
        await sql`delete from notifications where entity_id = any(${ids}::uuid[])`;
        await sql`delete from visit_feedback where visit_id = any(${ids}::uuid[])`;
        await sql`delete from visit_listings where visit_id = any(${ids}::uuid[])`;
        await sql`delete from activities where ref_id = any(${ids}::uuid[])`;
        await sql`delete from conversion_events where lead_id = ${lead.id} and created_at >= ${started}`.catch(() => {});
        await sql`delete from visits where id = any(${ids}::uuid[])`;
      }
      await sql`delete from tasks where lead_id = ${lead.id} and created_at >= ${started}`;
      await sql`delete from activities where lead_id = ${lead.id} and created_at >= ${started}`;
      await sql`delete from stage_history where lead_id = ${lead.id} and created_at >= ${started}`;
      await sql`update leads set stage_id = ${lead.stage_id}, status = 'open', visits_count = greatest(visits_count - 1, 0) where id = ${lead.id}`;
    });
  }
});

test('the admin nav follows the user language', async ({ page, context, baseURL }) => {
  await login(page, DEMO_USERS.agent);
  const url = new URL(baseURL ?? 'http://localhost:3000');
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'hi', domain: url.hostname, path: '/' }]);
  await page.goto('/app/leads');
  const nav = page.getByRole('navigation').filter({ visible: true }).first();
  await expect(nav.getByRole('link', { name: 'लीड्स' }).first()).toBeVisible({ timeout: 15_000 });
  await expect(nav.getByRole('link', { name: 'साइट विज़िट' }).first()).toBeVisible();
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'mr', domain: url.hostname, path: '/' }]);
  await page.goto('/app/leads');
  await expect(page.getByRole('navigation').filter({ visible: true }).first().getByRole('link', { name: 'साइट व्हिजिट' }).first()).toBeVisible({ timeout: 15_000 });
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', domain: url.hostname, path: '/' }]);
});

test('door QR check-in switches to Hindi and Marathi', async ({ page }) => {
  await page.goto('/kiosk/q/aw');
  const form = page.getByTestId('checkin-form');
  await expect(form).toBeVisible();
  const lang = page.getByTestId('kiosk-lang');
  await lang.getByRole('button', { name: 'हिंदी' }).click();
  await expect(form).toHaveAttribute('lang', 'hi');
  await expect(form.getByText('आपका नाम')).toBeVisible();
  await expect(form.getByRole('button', { name: 'घर किराए पर लेना' })).toBeVisible();
  // Errors come in the chosen language too.
  await page.getByTestId('checkin-submit').click();
  await expect(form.getByText('कृपया अपना नाम लिखें')).toBeVisible();
  await lang.getByRole('button', { name: 'मराठी' }).click();
  await expect(form.getByText('तुमचे नाव')).toBeVisible();
  await expect(form.getByText(/मी सहमत आहे/)).toBeVisible();
  await lang.getByRole('button', { name: 'English' }).click();
  await expect(form.getByText('Your name')).toBeVisible();
});
