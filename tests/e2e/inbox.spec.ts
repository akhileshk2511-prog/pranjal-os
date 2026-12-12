// M7 lane A: unified inbox and WhatsApp on the mock adapter. A director simulates a website chat and sees it
// arrive live; an agent WhatsApps a lead from the record (template outside the 24 hour window, live ticks, the
// mock customer's reply in under a few seconds, then free text), and works the inbox with the keyboard (J, R,
// "/" canned replies, internal note). The customer's number never appears in the agent's browser.
// Needs the worker running (pnpm dev runs it). Data created here is removed afterwards.
import { expect, test } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const started = new Date();
const touchedLeads: { id: string; first: Date | null; ttfc: number | null; status: string }[] = [];
const touchedConversations: string[] = [];

test.afterAll(async () => {
  // Let the mock's last scripted receipts and reply land before cleaning up.
  await new Promise((r) => setTimeout(r, 6_000));
  if (touchedConversations.length) {
    await sql`delete from activities where ref_table = 'messages' and ref_id in (select id from messages where conversation_id = any(${touchedConversations}::uuid[]) and created_at >= ${started})`;
    await sql`delete from messages where conversation_id = any(${touchedConversations}::uuid[]) and created_at >= ${started}`;
  }
  // Conversations this run created (lead WhatsApp threads and simulated website chats).
  await sql`delete from conversations where created_at >= ${started} and external_thread_id is null and channel in ('whatsapp', 'website_chat')`;
  for (const l of touchedLeads) {
    await sql`update leads set first_contacted_at = ${l.first}, time_to_first_contact_seconds = ${l.ttfc}, status = ${l.status} where id = ${l.id}`;
  }
  await sql.end();
});

test('a simulated website chat reaches the director inbox live', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await page.goto('/app/inbox');
  const list = page.getByTestId('conversation-list').filter({ visible: true });
  await expect(list.getByTestId('conversation-row').first()).toBeVisible();
  await page.getByTestId('simulate-menu').filter({ visible: true }).click();
  const t0 = Date.now();
  await page.getByTestId('simulate-website_chat').click();
  const row = list.getByTestId('conversation-row').filter({ hasText: 'Hello, I want to rent a 1 BHK near Andheri station' }).first();
  await expect(row).toBeVisible({ timeout: 4_000 });
  expect(Date.now() - t0).toBeLessThan(2_500);
  await row.click();
  await expect(page.getByTestId('thread-title').filter({ visible: true })).toHaveText('Website visitor');
});

test('an agent WhatsApps a lead from the record: template, ticks, mock reply, then free text', async ({ page }) => {
  test.setTimeout(60_000);
  const [lead] = await sql<{ id: string; code: string; phone: string; first: Date | null; ttfc: number | null; status: string }[]>`
    select l.id, l.code, c.primary_phone as phone, l.first_contacted_at as first, l.time_to_first_contact_seconds as ttfc, l.status
    from leads l join contacts c on c.id = l.contact_id join users u on u.email = ${DEMO_USERS.agent}
    where l.owner_user_id = u.id and l.deleted_at is null and l.status in ('new', 'open') and not c.do_not_contact
      and c.primary_phone like '+9190000%4'
      and not exists (select 1 from conversations cv where cv.channel = 'whatsapp' and cv.channel_address = c.primary_phone)
    order by l.code limit 1`;
  test.skip(!lead, 'No seeded lead for Asha with a fresh number ending 4');
  touchedLeads.push({ id: lead!.id, first: lead!.first, ttfc: lead!.ttfc, status: lead!.status });

  await login(page, DEMO_USERS.agent);
  await page.goto(`/app/leads/${lead!.id}`);
  await page.getByTestId('qa-wa').filter({ visible: true }).first().click();
  const dlg = page.getByTestId('whatsapp-composer');
  await expect(dlg).toBeVisible();
  await expect(dlg.getByTestId('window-label')).toHaveText(/Templates only/);
  await expect(dlg.getByTestId('send-button')).toBeDisabled();

  await dlg.getByTestId('template-button').click();
  await page.getByTestId('template-list').getByText('inbox_follow_up').click();
  await page.getByTestId('send-template').click();
  const out = dlg.locator('[data-testid="message"][data-direction="outbound"]').first();
  await expect(out).toContainText('following up on your enquiry');
  // Mock receipts: delivered then read.
  await expect(out.locator('[data-status="read"]')).toBeVisible({ timeout: 10_000 });
  // The mock customer replies (numbers ending 4), which opens the window.
  await expect(dlg.locator('[data-testid="message"][data-direction="inbound"]')).toContainText('(sample reply)', { timeout: 15_000 });
  await expect(dlg.getByTestId('window-label')).toHaveText(/Window open/);

  const [conv] = await sql<{ id: string }[]>`select id from conversations where channel = 'whatsapp' and channel_address = ${lead!.phone}`;
  touchedConversations.push(conv!.id);

  await dlg.getByTestId('composer-input').fill('Thanks. Saturday 11 am works for the visit.');
  await dlg.getByTestId('composer-input').press('Enter');
  await expect(dlg.locator('[data-testid="message"][data-direction="outbound"]').filter({ hasText: 'Saturday 11 am' })).toBeVisible();

  const html = await page.content();
  expect(html).not.toContain(lead!.phone.slice(-10));
  const [l] = await sql<{ first: Date | null }[]>`select first_contacted_at as first from leads where id = ${lead!.id}`;
  expect(l!.first).not.toBeNull();
});

test('the agent works the inbox with the keyboard: J, R, canned reply and an internal note', async ({ page }) => {
  await login(page, DEMO_USERS.agent);
  await page.goto('/app/inbox');
  const list = page.getByTestId('conversation-list').filter({ visible: true });
  await expect(list.getByTestId('conversation-row').first()).toBeVisible();
  await page.locator('body').press('j');
  const title = page.getByTestId('thread-title').filter({ visible: true });
  await expect(title).toBeVisible();
  const selected = await list.locator('[role="option"][aria-selected="true"] [data-conversation-id]').getAttribute('data-conversation-id');
  touchedConversations.push(selected!);

  await page.locator('body').press('r');
  const input = page.getByTestId('composer-input').filter({ visible: true });
  await expect(input).toBeFocused();
  // Internal note first: always allowed, even outside the WhatsApp window.
  await page.getByTestId('composer').filter({ visible: true }).getByRole('button', { name: 'Note', exact: true }).click();
  await input.fill('/');
  await expect(page.getByRole('listbox', { name: 'Canned replies' })).toBeVisible();
  await input.press('Enter');
  await expect(input).not.toHaveValue('/');
  await input.press('Enter');
  await expect(page.locator('[data-testid="message"][data-note="true"]').filter({ visible: true }).last()).toBeVisible();
});

test('W on the leads list opens the WhatsApp composer for the highlighted lead', async ({ page }) => {
  await login(page, DEMO_USERS.agent);
  await page.goto('/app/leads');
  await expect(page.locator('[data-slot="data-table"] [role="row"][data-row-id]').filter({ visible: true }).first()).toBeVisible();
  await page.locator('body').press('j');
  await page.locator('body').press('w');
  const dlg = page.getByTestId('whatsapp-composer');
  await expect(dlg).toBeVisible();
  await expect(dlg.getByTestId('composer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
});
