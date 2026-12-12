// M8 lane D: walk-in kiosk, front desk and door QR.
//   1. A director adds a kiosk and gets a pairing code; a "tablet" (fresh browser context) pairs with it.
//   2. A visitor checks in on the kiosk with chips; thank-you shows the agent and matches in under 5 s.
//   3. The front desk sees the visitor live, gets the re-visit banner, and a quick add with Asha picked
//      toasts Asha's screen: "Walk-in at front desk: Name, 2 BHK rent Lokhandwala".
//   4. Offline: a check-in made with the network down is queued in IndexedDB and synced when it returns.
//   5. The door QR page and its server-rendered QR image.
// Fake +91 90000 6XXXX numbers; removes its own rows afterwards.
import { expect, test, type Browser, type Page } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
// Numbers end in 9: the mock WhatsApp marks them read and never sends a sample reply back.
const stamp = Number(String(Date.now()).slice(-3));
const phoneFor = (n: number) => `900006${String((stamp + n) % 1000).padStart(3, '0')}9`;
const PHONE_A = phoneFor(0);
const PHONE_B = phoneFor(1);
const PHONE_C = phoneFor(2);
const KIOSK = `E2E kiosk ${stamp}`;

const NAMES = ['Kiosk Visitor', 'Desk Visitor', 'Offline Visitor'];

async function cleanup() {
  // By name and the 90000 6XXXX range too, so rows a queued retry wrote after an earlier failed run go as well.
  const contacts = await sql<{ id: string; phone: string }[]>`select id, phone_normalized as phone from contacts where phone_normalized like '900006%' and full_name in ${sql(NAMES)}`;
  const phones = [...new Set([PHONE_A, PHONE_B, PHONE_C, ...contacts.map((c) => c.phone)])];
  const leads = await sql<{ id: string }[]>`select l.id from leads l join contacts c on c.id = l.contact_id where c.phone_normalized in ${sql(phones)}`;
  for (const l of leads) {
    for (const t of ['walk_ins', 'messages', 'tracked_links', 'conversations', 'matches', 'activities', 'assignment_log', 'utm_touches', 'lead_enquiries', 'tasks']) {
      await sql`delete from ${sql(t)} where lead_id = ${l.id}`;
    }
    await sql`delete from tasks where lead_id = ${l.id}`;
    await sql`delete from leads where id = ${l.id}`;
  }
  const e164 = phones.map((p) => `+91${p}`);
  await sql`delete from walk_ins where phone in ${sql(e164)} or (phone like '+91900006%' and name in ${sql(NAMES)})`;
  await sql`delete from messages where conversation_id in (select id from conversations where channel_address in ${sql(e164)})`;
  await sql`delete from conversations where channel_address in ${sql(e164)}`;
  await sql`update contacts set deleted_at = now(), primary_email = null where phone_normalized in ${sql(phones)}`;
  const keys = await sql<{ id: string }[]>`select id from api_keys where name like 'E2E kiosk%'`;
  for (const k of keys) await sql`delete from otp_challenges where phone = ${`pair:${k.id}`}`;
  await sql`delete from api_keys where name like 'E2E kiosk%'`;
}

test.beforeAll(cleanup);
test.afterAll(async () => {
  await cleanup();
  await sql.end();
});

const visible = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });

async function pairTablet(browser: Browser, director: Page) {
  await director.goto('/app/settings/kiosk');
  await visible(director, 'kiosk-add').first().click();
  await director.getByLabel('Name').fill(KIOSK);
  await director.getByTestId('kiosk-create').click();
  const code = (await director.getByTestId('kiosk-pairing-code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  await director.getByRole('button', { name: 'Done' }).click();
  await expect(visible(director, 'kiosk-row').filter({ hasText: KIOSK })).toContainText('Waiting for pairing');

  const tablet = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const page = await tablet.newPage();
  await page.goto('/kiosk');
  await expect(page.getByTestId('kiosk-unpaired')).toBeVisible();
  await page.goto(`/kiosk/pair?code=${encodeURIComponent(code)}`);
  await page.getByRole('button', { name: 'Pair this tablet' }).click();
  await expect(page.getByTestId('checkin-form')).toBeVisible({ timeout: 15_000 });
  return { tablet, page };
}

async function fillCheckIn(page: Page, name: string, phone: string) {
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByTestId('chip-intent-rent').click();
  await page.getByTestId('chip-bhk-2').click();
  await page.getByTestId('chip-budget-r2').click();
  await page.getByTestId('chip-area-Lokhandwala').click();
  await page.getByRole('checkbox', { name: /record my visit/ }).check();
}

test('kiosk pairing, visitor check-in, front desk log, re-visit, agent toast and offline queue', async ({ browser, page: director }) => {
  test.setTimeout(120_000);
  await login(director, DEMO_USERS.director);
  const { tablet, page: kiosk } = await pairTablet(browser, director);

  // ---- 2. visitor checks in on the kiosk
  await fillCheckIn(kiosk, 'Kiosk Visitor', PHONE_A);
  const t0 = Date.now();
  await kiosk.getByTestId('checkin-submit').click();
  await expect(kiosk.getByTestId('checkin-done')).toBeVisible();
  const ms = Date.now() - t0;
  console.info(`[walkins e2e] kiosk submit to thank-you screen: ${ms} ms`);
  expect(ms).toBeLessThan(5000);
  await expect(kiosk.getByTestId('checkin-done')).toContainText('Thank you, Kiosk.');
  await expect(kiosk.getByTestId('checkin-agent')).toContainText('will meet you');

  const [row] = await sql<{ whatsapp_sent_at: Date | null; mode: string; consent_given: boolean }[]>`select whatsapp_sent_at, mode, consent_given from walk_ins where phone = ${`+91${PHONE_A}`}`;
  expect(row).toMatchObject({ mode: 'kiosk', consent_given: true });
  expect(row!.whatsapp_sent_at).not.toBeNull();
  const [msg] = await sql<{ body: string; provider: string; status: string }[]>`select m.body, m.provider, m.status from messages m join contacts c on c.id = m.contact_id where c.phone_normalized = ${PHONE_A} and m.direction = 'outbound'`;
  expect(msg!.provider).toBe('mock');
  expect(msg!.status).not.toBe('failed');

  await kiosk.getByTestId('checkin-next').click();
  await expect(kiosk.getByTestId('checkin-form')).toBeVisible();
  await expect(kiosk.getByLabel('Your name')).toHaveValue('');

  // ---- 3. front desk: live log, re-visit banner, quick add with Asha, toast on Asha's screen
  const deskCtx = await browser.newContext();
  const desk = await deskCtx.newPage();
  await login(desk, 'frontdesk@example.com');
  await desk.goto('/app/walk-ins');
  await expect(visible(desk, 'walkin-row').filter({ hasText: 'Kiosk Visitor' })).toContainText('2 BHK rent Lokhandwala');

  const agentCtx = await browser.newContext();
  const agent = await agentCtx.newPage();
  await login(agent, DEMO_USERS.agent);
  await agent.waitForTimeout(1500); // realtime stream connects

  const form = visible(desk, 'walkin-quick-add');
  await form.getByLabel('Mobile').fill(PHONE_A);
  await expect(visible(desk, 'walkin-known')).toContainText('Returning visitor: 1 earlier visit');
  await expect(form.getByLabel('Name')).toHaveValue('Kiosk Visitor');
  await form.getByLabel('Mobile').fill(PHONE_B);
  await expect(visible(desk, 'walkin-known')).toHaveCount(0);
  await form.getByLabel('Name').fill('Desk Visitor');
  await form.getByTestId('qa-intent-rent').click();
  await form.getByTestId('qa-bhk-2').click();
  await form.getByTestId('qa-area-Lokhandwala').click();
  const asha = await sql<{ id: string }[]>`select id from users where email = ${DEMO_USERS.agent}`;
  await form.getByTestId('qa-agent').selectOption(asha[0]!.id);
  await form.getByRole('checkbox', { name: /Visitor agreed/ }).check();
  await form.getByTestId('qa-submit').click();
  await expect(desk.getByText(/Desk Visitor checked in, with Asha Testagent/)).toBeVisible({ timeout: 10_000 });
  await expect(agent.getByText('Walk-in at front desk')).toBeVisible({ timeout: 10_000 });
  await expect(agent.getByText('Desk Visitor, 2 BHK rent Lokhandwala')).toBeVisible();
  const deskRow = visible(desk, 'walkin-row').filter({ hasText: 'Desk Visitor' });
  await expect(deskRow).toContainText('Waiting');
  await deskRow.getByRole('button', { name: 'Mark Desk Visitor attended' }).click();
  await expect(deskRow).toContainText('With agent');

  // ---- 4. offline: queued in IndexedDB, synced when back online
  await tablet.setOffline(true);
  await fillCheckIn(kiosk, 'Offline Visitor', PHONE_C);
  await kiosk.getByTestId('checkin-submit').click();
  await expect(kiosk.getByTestId('checkin-queued')).toBeVisible();
  await expect(kiosk.getByTestId('kiosk-queue')).toContainText('1 waiting to send');
  expect(await sql`select 1 from walk_ins where phone = ${`+91${PHONE_C}`}`).toHaveLength(0);
  await tablet.setOffline(false);
  await kiosk.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => (await sql`select 1 from walk_ins where phone = ${`+91${PHONE_C}`}`).length, { timeout: 15_000 }).toBe(1);
  await expect(kiosk.getByTestId('kiosk-queue')).toHaveCount(0);

  await Promise.all([tablet.close(), deskCtx.close(), agentCtx.close()]);
});

test('kiosk API refuses unpaired devices and only creates walk-ins', async ({ request }) => {
  const res = await request.post('/api/kiosk/walk-ins', { data: { clientId: crypto.randomUUID(), name: 'Nope', phone: PHONE_C, chips: { intent: 'rent' }, consent: true } });
  expect(res.status()).toBe(401);
  const bad = await request.post('/api/kiosk/walk-ins', { headers: { Cookie: 'pos_kiosk=kio_aaaaaaaaaa_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' }, data: {} });
  expect(bad.status()).toBe(401);
});

test('door QR page and its QR image', async ({ page, request }) => {
  const img = await request.get('/api/kiosk/qr/aw');
  expect(img.status()).toBe(200);
  expect(img.headers()['content-type']).toContain('image/svg+xml');
  expect(await img.text()).toContain('<svg');
  expect((await request.get('/api/kiosk/qr/nope')).status()).toBe(404);
  await page.goto('/kiosk/q/aw');
  await expect(page.getByTestId('checkin-form')).toBeVisible();
  await expect(page.getByText('Andheri West office')).toBeVisible();
});
