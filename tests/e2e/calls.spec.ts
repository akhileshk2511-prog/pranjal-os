// M6 lane C: click-to-call on mock telephony. A caller calls a lead from the record, the mock call completes,
// the outcome is saved and the recording plays on the timeline. The customer's number never reaches the
// caller's browser (DOM or network). A missed inbound call (provider webhook) creates a callback task.
// Needs the worker running (pnpm dev runs it). Uses a seeded lead of caller5; its state is restored afterwards.
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const CALLER = 'caller5@example.com';
const started = new Date();

interface Target {
  leadId: string;
  code: string;
  phone: string;
  first: Date | null;
  ttfc: number | null;
  status: string;
}
const touched: Target[] = [];

async function pickLead(lastDigits: string, skip: string[] = []): Promise<Target> {
  const [r] = await sql<{ id: string; code: string; phone: string; first: Date | null; ttfc: number | null; status: string }[]>`
    select l.id, l.code, c.primary_phone as phone, l.first_contacted_at as first, l.time_to_first_contact_seconds as ttfc, l.status
    from leads l join contacts c on c.id = l.contact_id join users u on u.email = ${CALLER}
    where (l.owner_user_id = u.id or l.presales_user_id = u.id) and l.deleted_at is null and l.status in ('new', 'open')
      and position(right(c.primary_phone, 1) in ${lastDigits}) > 0 and not (l.id = any(${skip}::uuid[]))
    order by l.code limit 1`;
  if (!r) throw new Error('No seeded lead for caller5. Run pnpm db:seed.');
  const t = { leadId: r.id, code: r.code, phone: r.phone, first: r.first, ttfc: r.ttfc, status: r.status };
  touched.push(t);
  return t;
}

test.afterAll(async () => {
  const ids = touched.map((t) => t.leadId);
  if (ids.length) {
    const calls = (await sql<{ id: string }[]>`select id from calls where lead_id = any(${ids}::uuid[]) and created_at >= ${started}`).map((r) => r.id);
    if (calls.length) {
      await sql`delete from activities where ref_table = 'calls' and ref_id = any(${calls}::uuid[])`;
      const media = (await sql<{ m: string }[]>`select media_id as m from call_recordings where call_id = any(${calls}::uuid[]) and media_id is not null`).map((r) => r.m);
      await sql`delete from transcripts where recording_id in (select id from call_recordings where call_id = any(${calls}::uuid[]))`;
      await sql`delete from call_recordings where call_id = any(${calls}::uuid[])`;
      await sql`delete from calls where id = any(${calls}::uuid[])`;
      if (media.length) await sql`delete from media where id = any(${media}::uuid[])`;
    }
    const tasks = (await sql<{ id: string }[]>`select id from tasks where lead_id = any(${ids}::uuid[]) and created_at >= ${started}`).map((r) => r.id);
    if (tasks.length) {
      await sql`delete from reminders where entity_type = 'task' and entity_id = any(${tasks}::uuid[])`.catch(() => undefined);
      await sql`delete from notifications where entity_type = 'task' and entity_id = any(${tasks}::uuid[])`.catch(() => undefined);
      await sql`delete from tasks where id = any(${tasks}::uuid[])`;
    }
    for (const t of touched) {
      await sql`update leads set first_contacted_at = ${t.first}, time_to_first_contact_seconds = ${t.ttfc}, status = ${t.status}::lead_status where id = ${t.leadId}`;
    }
  }
  await sql.end();
});

/** Collects every response body the browser receives, to prove the raw number is never sent. */
function captureBodies(page: Page): string[] {
  const bodies: string[] = [];
  page.on('response', async (res) => {
    const type = res.headers()['content-type'] ?? '';
    if (/audio|image|font/.test(type)) return;
    try {
      bodies.push(await res.text());
    } catch {
      /* redirects and aborted requests have no body */
    }
  });
  return bodies;
}

test('caller calls a lead, the mock call completes and the recording plays on the timeline, number never exposed', async ({ page }) => {
  test.setTimeout(90_000);
  const lead = await pickLead('1234567');
  const digits = lead.phone.replace(/\D/g, '').slice(-10);
  const bodies = captureBodies(page);

  await login(page, CALLER);
  await page.goto(`/app/leads/${lead.code}`);
  const actions = page.getByTestId('quick-actions').filter({ visible: true }).first();
  await actions.getByRole('button', { name: 'Call', exact: true }).click();

  const pill = page.getByTestId('call-pill');
  await expect(pill).toBeVisible();
  await expect(page.getByTestId('call-pill-number')).toContainText(/\+91 9XXXX XX\d{3}/);
  // Mock: rings, answers, talks (time compressed) and ends.
  await expect(pill).toHaveAttribute('data-status', 'completed', { timeout: 45_000 });

  const outcome = page.getByTestId('call-outcome');
  await expect(outcome).toBeVisible();
  await expect(outcome.getByRole('radio', { name: /Interested/ })).toBeVisible();
  await page.keyboard.press('1');
  await expect(outcome.getByRole('radio', { name: /Interested/ })).toHaveAttribute('aria-checked', 'true');
  await outcome.getByTestId('call-outcome-save').click();
  await expect(outcome).toBeHidden();

  // The call lands on the timeline with an audio player once the recording is stored.
  const audio = page.locator('audio[aria-label="Call recording"]').filter({ visible: true }).first();
  await expect(audio).toBeVisible({ timeout: 20_000 });
  const src = await audio.getAttribute('src');
  expect(src).toMatch(/^\/api\/calls\/[0-9a-f-]{36}\/recording$/);
  const rec = await page.request.get(src!);
  expect(rec.status()).toBe(200);
  expect(rec.headers()['content-type']).toContain('audio/');

  // First contact is recorded (stops the SLA clock).
  const [row] = await sql<{ first: Date | null }[]>`select first_contacted_at as first from leads where id = ${lead.leadId}`;
  expect(row!.first).not.toBeNull();

  // The raw number is nowhere: not in the DOM, not in any response (pages, RSC payloads, server actions).
  const html = await page.content();
  expect(html).not.toContain(digits);
  expect(html).not.toContain(digits.slice(0, 5) + ' ' + digits.slice(5));
  await page.waitForTimeout(500);
  for (const b of bodies) {
    expect(b.includes(digits), 'a response contained the raw number').toBe(false);
  }
});

test('a missed inbound call creates a callback task and shows on the timeline', async ({ page, request }) => {
  test.setTimeout(60_000);
  const lead = await pickLead('1234567', touched.map((t) => t.leadId));
  const [org] = await sql<{ id: string }[]>`select id from organisations where slug = 'pranjal-properties'`;
  const secret = process.env.TELEPHONY_WEBHOOK_SECRET ?? process.env.AUTH_SECRET ?? '';
  const id = `mock_in_e2e_${Date.now()}`;
  const base = { provider: 'mock', providerCallId: id, orgId: org!.id, direction: 'inbound', from: lead.phone, to: '+912240000100' };
  const now = Date.now();

  const bad = await request.post('/api/webhooks/telephony/mock', { data: { events: [] }, headers: { 'x-telephony-secret': 'wrong' } });
  expect(bad.status()).toBe(401);

  const res = await request.post('/api/webhooks/telephony/mock', {
    headers: { 'x-telephony-secret': secret },
    data: {
      events: [
        { ...base, type: 'call.ringing', at: new Date(now).toISOString() },
        { ...base, type: 'call.missed', at: new Date(now + 20_000).toISOString(), endReason: 'no_answer', durationSeconds: 20, talkSeconds: 0 },
      ],
    },
  });
  expect(res.status()).toBe(200);

  await expect.poll(async () => (await sql<{ status: string }[]>`select status from calls where provider_call_id = ${id}`)[0]?.status, { timeout: 45_000 }).toBe('missed');
  const tasks = await sql`select id from tasks where lead_id = ${lead.leadId} and source = 'missed_call' and status = 'open'`;
  expect(tasks).toHaveLength(1);

  await login(page, CALLER);
  await page.goto(`/app/leads/${lead.code}`);
  await expect(page.getByText('Missed call', { exact: true }).filter({ visible: true }).first()).toBeVisible();
});

test('calling lists: the cold list is blocked until it has a 140-series ID; outcomes settings load', async ({ page }) => {
  await login(page, 'meghna@example.com');
  await page.goto('/app/call-queues');
  const list = page.getByTestId('queue-list').filter({ visible: true }).first();
  await expect(list.getByText('New enquiries, first call')).toBeVisible();
  await list.getByText('Oshiwara owners, cold outreach').click();
  await expect(page.getByTestId('queue-compliance').filter({ visible: true }).first()).toContainText('140-series');
  await expect(page.getByTestId('queue-activate').filter({ visible: true }).first()).toBeDisabled();
  // Numbers on the list are masked.
  await expect(page.getByTestId('queue-items').filter({ visible: true }).first()).toContainText('+91 9XXXX XX');
  await page.goto('/app/settings/dispositions');
  await expect(page.getByTestId('disposition-row').filter({ visible: true })).toHaveCount(9);
});
