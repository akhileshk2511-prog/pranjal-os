// Lane M6 D: a caller works a 50-lead queue end to end in power mode using only the keyboard, on mock telephony.
// The mock answers by the number's last digit (0 no answer, 9 busy, 8 failed, else answered), so the run mixes
// connected and not-connected calls. A manager's wallboard is open in a second context and must update live.
// Run the app with MOCK_CALL_SPEED=fast. Fixture leads use fake +91 90009 XXXXX numbers and are removed afterwards.
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const TAG = Date.now().toString().slice(-6);
const QUEUE = `E2E power queue ${TAG}`;
const N = 50;
const CALLER = 'caller1@example.com';
const PHONE_PREFIX = '+9190009';

async function cleanup() {
  const qs = await sql<{ id: string }[]>`select id from call_queues where name like 'E2E power queue %'`;
  const leadRows = await sql<{ id: string; contact_id: string }[]>`
    select l.id, l.contact_id from leads l join contacts c on c.id = l.contact_id where c.primary_phone like ${PHONE_PREFIX + '%'}`;
  const leadIds = leadRows.map((r) => r.id);
  const contactIds = leadRows.map((r) => r.contact_id);
  for (const q of qs) {
    await sql`delete from qa_scorecards where call_id in (select id from calls where queue_id = ${q.id})`;
    await sql`delete from transcripts where recording_id in (select r.id from call_recordings r join calls c on c.id = r.call_id where c.queue_id = ${q.id})`;
    await sql`delete from call_recordings where call_id in (select id from calls where queue_id = ${q.id})`;
    await sql`delete from calls where queue_id = ${q.id}`;
    await sql`delete from call_queue_items where queue_id = ${q.id}`;
    await sql`delete from call_queue_members where queue_id = ${q.id}`;
    await sql`delete from call_queues where id = ${q.id}`;
  }
  await sql`delete from call_scripts where name like 'E2E power queue %'`;
  if (leadIds.length) {
    await sql`delete from calls where lead_id = any(${leadIds}::uuid[])`;
    await sql`delete from reminders where entity_type = 'task' and entity_id in (select id from tasks where lead_id = any(${leadIds}::uuid[]))`;
    await sql`delete from notifications where entity_type = 'task' and entity_id in (select id from tasks where lead_id = any(${leadIds}::uuid[]))`.catch(() => undefined);
    await sql`delete from tasks where lead_id = any(${leadIds}::uuid[])`;
    await sql`delete from activities where lead_id = any(${leadIds}::uuid[])`;
    await sql`delete from leads where id = any(${leadIds}::uuid[])`;
    await sql`delete from contacts where id = any(${contactIds}::uuid[])`;
  }
}

/** 50 fresh rental leads owned by the caller, and an active power queue with one item per lead. */
async function seedQueue(): Promise<string> {
  const [org] = await sql<{ id: string }[]>`select id from organisations order by created_at limit 1`;
  const [caller] = await sql<{ id: string }[]>`select id from users where email = ${CALLER}`;
  const [pipe] = await sql<{ id: string; stage_id: string }[]>`
    select p.id, (select s.id from stages s where s.pipeline_id = p.id and s.deleted_at is null order by s.position limit 1) as stage_id
    from pipelines p where p.name = 'Rental' and p.deleted_at is null limit 1`;
  const [src] = await sql<{ id: string }[]>`select id from lead_sources where deleted_at is null order by name limit 1`;
  const orgId = org!.id;
  const content = {
    sections: [{ title: 'Opening', body: 'Hi {{lead.first_name}}, this is {{caller.first_name}} from {{org.name}} about your {{lead.bhk}} enquiry.' }],
    objections: [{ trigger: 'Brokerage is too high', reply: 'Understood {{lead.first_name}}. We only charge on a closed deal.' }],
    quickFields: ['bhk', 'budget', 'temperature'],
  };
  const [script] = await sql<{ id: string }[]>`
    insert into call_scripts (organisation_id, name, version, content, is_active) values (${orgId}, ${QUEUE + ' script'}, 1, ${sql.json(content)}, true) returning id`;
  const [q] = await sql<{ id: string }[]>`
    insert into call_queues (organisation_id, name, mode, list_kind, status, retry_rules, script_id)
    values (${orgId}, ${QUEUE}, 'power', 'enquired', 'active', ${sql.json({ maxAttempts: 3, byDisposition: {} })}, ${script!.id})
    returning id`;
  await sql`insert into call_queue_members (organisation_id, queue_id, user_id, daily_target) values (${orgId}, ${q!.id}, ${caller!.id}, 80)`;
  for (let i = 0; i < N; i++) {
    const phone = `${PHONE_PREFIX}${TAG.slice(-3)}${String(i).padStart(2, '0')}`; // last digit = i % 10
    const [c] = await sql<{ id: string }[]>`
      insert into contacts (organisation_id, full_name, first_name, primary_phone, phone_normalized)
      values (${orgId}, ${`Dialer Demo ${i + 1}`}, 'Dialer', ${phone}, ${phone.slice(-10)}) returning id`;
    const [l] = await sql<{ id: string }[]>`
      insert into leads (organisation_id, code, contact_id, pipeline_id, stage_id, source_id, intent, owner_user_id, bhk_min, bhk_max, rent_max_paise)
      values (${orgId}, ${`E2E-D${TAG}-${i}`}, ${c!.id}, ${pipe!.id}, ${pipe!.stage_id}, ${src!.id}, 'rent', ${caller!.id}, 2, 2, ${8_500_000})
      returning id`;
    await sql`insert into call_queue_items (organisation_id, queue_id, lead_id, contact_id, phone, priority) values (${orgId}, ${q!.id}, ${l!.id}, ${c!.id}, ${phone}, ${N - i})`;
  }
  return q!.id;
}

const phaseOf = (page: Page) => page.getByTestId('dialer').filter({ visible: true }).getAttribute('data-phase');

async function wallboardDone(page: Page): Promise<number> {
  const t = await page.locator(`[data-testid="wallboard-queue"][data-queue="${QUEUE}"] [data-testid="wallboard-queue-progress"]`).filter({ visible: true }).textContent();
  return Number((t ?? '0/0').split('/')[0]);
}

test.beforeAll(async () => {
  await cleanup();
});
test.afterAll(async () => {
  await cleanup();
  await sql.end();
});

test('caller works a 50-lead queue in power mode with the keyboard; wallboard follows live', async ({ browser }) => {
  test.setTimeout(6 * 60_000);
  const queueId = await seedQueue();

  // Manager watches the wallboard.
  const mgrCtx = await browser.newContext();
  const mgr = await mgrCtx.newPage();
  await login(mgr, DEMO_USERS.manager);
  await mgr.goto('/app/calls/wallboard');
  await expect(mgr.locator(`[data-testid="wallboard-queue"][data-queue="${QUEUE}"]`).filter({ visible: true })).toContainText(`0/${N}`);

  // Caller opens the floor and starts a power session.
  const callerCtx = await browser.newContext();
  const page = await callerCtx.newPage();
  await login(page, CALLER);
  await page.goto('/app/calls');
  const card = page.locator(`[data-testid="queue-card"][data-queue="${QUEUE}"]`).filter({ visible: true });
  await expect(card.getByTestId('queue-progress')).toHaveText(`0/${N}`);
  await page.goto(`/app/calls/session/${queueId}?mode=power`);
  await page.getByLabel('Wrap-up seconds').filter({ visible: true }).selectOption('0');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); // keys go to the dialer, not the select
  const started = Date.now();
  await page.keyboard.press('Space');

  // Script panel fills lead variables; objection search is one keypress away.
  await expect(page.getByText(/^Hi Dialer, this is Caller from .+ about your 2 BHK enquiry\.$/).filter({ visible: true })).toBeVisible({ timeout: 15_000 });

  let answered = 0;
  let notAnswered = 0;
  const callbacks: string[] = [];
  for (let i = 0; i < N; i++) {
    // Wait until this call is either live or already ended (not answered).
    await expect.poll(() => phaseOf(page), { timeout: 15_000 }).toMatch(/in_call|outcome/);
    const name = (await page.getByTestId('dialer-lead-name').filter({ visible: true }).textContent()) ?? '';
    if ((await phaseOf(page)) === 'in_call') {
      answered++;
      await page.keyboard.press('Space'); // hang up
    } else notAnswered++;
    const form = page.getByTestId('outcome-form').filter({ visible: true });
    await expect(form).toBeVisible(); // opens by itself on hang-up
    const connected = (await form.locator('[role="radio"][aria-checked="true"]').count()) === 0;
    if (connected && i % 5 === 1) {
      // Schedule a callback: B then 1 (in one hour).
      await page.keyboard.press('b');
      await page.keyboard.press('1');
      await expect(form.getByTestId('follow-up-label')).toBeVisible();
      callbacks.push(name.trim());
    } else if (connected) {
      await page.keyboard.press(i % 2 ? '4' : '1'); // not interested / interested
    }
    await expect(form.locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('dialer-progress').filter({ visible: true })).toHaveText(`${i + 1}/${N}`);

    if (i === 14) {
      // The wallboard updates without a reload while the run is going.
      await expect.poll(() => wallboardDone(mgr), { timeout: 10_000 }).toBeGreaterThanOrEqual(10);
    }
  }

  await expect(page.getByTestId('session-done').filter({ visible: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('done-progress').filter({ visible: true })).toHaveText(`${N}/${N}`);
  const elapsed = Date.now() - started;
  expect(answered).toBeGreaterThan(20);
  expect(notAnswered).toBeGreaterThan(5);
  expect(answered + notAnswered).toBe(N);
  expect(callbacks.length).toBeGreaterThan(0);
  // Mock calls are compressed (MOCK_CALL_SPEED=fast); 50 keyboard-driven calls should take a few seconds each at most.
  expect(elapsed).toBeLessThan(4 * 60_000);

  // Wallboard reaches 50/50 live.
  await expect.poll(() => wallboardDone(mgr), { timeout: 10_000 }).toBe(N);

  // Queue shows 50/50 done on the floor.
  await page.goto('/app/calls');
  await expect(page.locator(`[data-testid="queue-card"][data-queue="${QUEUE}"]`).filter({ visible: true }).getByTestId('queue-progress')).toHaveText(`${N}/${N}`);

  // Scheduled callbacks appear in the caller's tasks.
  await page.goto('/app/tasks');
  for (const who of callbacks.slice(0, 3)) {
    await expect(page.getByText(`Call back ${who}`, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  }

  // Database agrees: every item worked, one call per lead, dispositions saved.
  const [db] = await sql<{ worked: number; calls: number; disposed: number; tasks: number }[]>`
    select (select count(*)::int from call_queue_items where queue_id = ${queueId} and (status <> 'pending' or attempts > 0)) as worked,
      (select count(*)::int from calls where queue_id = ${queueId}) as calls,
      (select count(*)::int from calls where queue_id = ${queueId} and disposition_id is not null) as disposed,
      (select count(*)::int from tasks t join call_queue_items i on i.lead_id = t.lead_id where i.queue_id = ${queueId} and t.type = 'callback') as tasks`;
  expect(db).toEqual({ worked: N, calls: N, disposed: N, tasks: callbacks.length });
  const summary = `${N} calls in ${Math.round(elapsed / 1000)} s (${answered} answered, ${notAnswered} not answered, ${callbacks.length} callbacks)`;
  test.info().annotations.push({ type: 'run', description: summary });
  console.log(`dialer run: ${summary}`);


  // QA: the manager scores one of the connected calls and it lands in the scored list.
  await mgr.goto('/app/calls/qa');
  await mgr.getByTestId('qa-row').filter({ visible: true }).filter({ hasText: 'Dialer Demo' }).first().getByRole('link').click();
  await mgr.getByLabel('Opening and introduction score').filter({ visible: true }).fill('5');
  await mgr.getByLabel('Clear next step score').filter({ visible: true }).fill('10');
  await expect(mgr.getByTestId('qa-total').filter({ visible: true })).toHaveText('25%');
  await mgr.getByRole('button', { name: 'Save scorecard' }).filter({ visible: true }).click();
  await expect(mgr).toHaveURL(/\/app\/calls\/qa\?tab=scored/);
  await expect(mgr.getByTestId('qa-row').filter({ visible: true }).filter({ hasText: 'Dialer Demo' }).first()).toContainText('25%');

  // The script is editable in settings (directors; every save is a new version).
  const dirCtx = await browser.newContext();
  const dir = await dirCtx.newPage();
  await login(dir, DEMO_USERS.director);
  await dir.goto('/app/settings/scripts');
  await expect(dir.getByText(`${QUEUE} script`).filter({ visible: true }).first()).toBeVisible();

  await dirCtx.close();
  await mgrCtx.close();
  await callerCtx.close();
});
