// WhatsApp on the mock adapter: the settings screen (webhook details, friendly connect errors, bot off by default)
// and the inbox features (quoted reply, reply buttons, a menu, a reaction, pausing the bot).
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const PHONE = '+919000045679'; // last digit 9: the mock reads our messages and does not answer
let saved: Record<string, unknown>[] = [];

test.beforeAll(async () => {
  saved = await sql`select * from integration_accounts where domain = 'whatsapp' and provider = 'meta_cloud'`;
  await sql`delete from integration_accounts where domain = 'whatsapp' and provider = 'meta_cloud'`;
});
test.afterAll(async () => {
  await sql`delete from conversations where channel_address = ${PHONE}`;
  await sql`delete from integration_accounts where domain = 'whatsapp' and provider = 'meta_cloud'`;
  for (const a of saved) await sql`insert into integration_accounts ${sql(a)}`;
  await sql.end();
});

const openSettings = (page: Page) => page.goto('/app/settings/integrations?tab=whatsapp');

test('settings show what to paste in Meta, explain a wrong id, and keep the bot off until switched on', async ({ page }) => {
  await login(page, DEMO_USERS.director);
  await openSettings(page);
  const s = page.getByTestId('whatsapp-settings');
  await expect(s.getByText('/api/webhooks/whatsapp')).toBeVisible();
  await expect(s.getByText('Not connected', { exact: true })).toBeVisible();

  const form = s.getByTestId('whatsapp-connect-form');
  await form.getByLabel('Phone number ID').fill('+91 98200 00000');
  await form.getByLabel('WhatsApp Business Account ID').fill('123456789012');
  await form.getByLabel('Permanent access token').fill('x');
  await form.getByLabel('App secret').fill('x');
  await form.getByRole('button', { name: 'Check and connect' }).click();
  await expect(form.getByText('It is not the phone number itself').first()).toBeVisible();

  const bot = s.getByTestId('bot-switch');
  await expect(bot).toHaveAttribute('data-state', 'unchecked');
  await bot.click();
  await s.getByLabel('What the bot should know').fill('Office hours 10 to 7.');
  await s.getByTestId('save-behaviour').click();
  await expect(page.getByText('Saved. The bot is on.')).toBeVisible();
  await page.reload();
  await expect(bot).toHaveAttribute('data-state', 'checked');
});

test('the inbox quotes, asks with buttons and a menu, reacts, and pauses the bot', async ({ page }) => {
  await sql`delete from integration_accounts where domain = 'whatsapp' and provider = 'meta_cloud'`;
  await sql`insert into integration_accounts (organisation_id, domain, provider, name, status, config)
    select id, 'whatsapp', 'meta_cloud', 'WhatsApp', 'disconnected', ${sql.json({ bot: { enabled: true } })} from organisations where slug = 'pranjal-properties'`;
  const [c] = await sql<{ id: string }[]>`
    insert into conversations (organisation_id, channel, channel_address, display_name, status, last_message_at, last_inbound_at, last_message_preview, unread_count)
    select id, 'whatsapp', ${PHONE}, 'Zoya Test', 'open', now() + interval '1 minute', now(), 'Is the flat still free?', 1 from organisations where slug = 'pranjal-properties' returning id`;
  await sql`insert into messages (organisation_id, conversation_id, channel, direction, body, status, provider, provider_message_id)
    select organisation_id, id, 'whatsapp', 'inbound', 'Is the flat still free?', 'received', 'mock', ${`wamid.e2e.${c!.id}`} from conversations where id = ${c!.id}`;

  await login(page, DEMO_USERS.director);
  await page.goto('/app/inbox');
  await page.locator(`[data-conversation-id="${c!.id}"]`).filter({ visible: true }).click();
  const theirs = page.locator('[data-testid="message"][data-direction="inbound"]').filter({ visible: true }).first();
  const ours = page.locator('[data-testid="message"][data-direction="outbound"]').filter({ visible: true });
  await expect(theirs).toContainText('Is the flat still free?');

  await page.getByRole('button', { name: 'Reply to this message' }).filter({ visible: true }).first().click();
  await expect(page.getByTestId('replying-to').filter({ visible: true })).toContainText('Is the flat still free?');
  const input = page.getByTestId('composer-input').filter({ visible: true });
  await input.fill('Yes, it is.');
  await input.press('Enter');
  await expect(ours.filter({ hasText: 'Yes, it is.' }).getByTestId('quoted')).toContainText('Is the flat still free?');
  await expect(page.getByTestId('replying-to')).toHaveCount(0);

  await page.getByTestId('choices-button').filter({ visible: true }).click();
  const form = page.getByTestId('choices-form');
  await form.getByLabel('Question').fill('Rent or buy?');
  await form.getByLabel('Choice 1', { exact: true }).fill('Rent');
  await form.getByLabel('Choice 2', { exact: true }).fill('Buy');
  await form.getByTestId('send-choices').click();
  await expect(ours.filter({ hasText: 'Rent or buy?' }).getByTestId('interactive')).toContainText('Buy');

  await page.getByTestId('choices-button').filter({ visible: true }).click();
  await form.getByLabel('Question').fill('Which area?');
  for (const [i, v] of ['Andheri West', 'Oshiwara', 'Versova', 'Juhu'].entries()) {
    if (i > 1) await form.getByRole('button', { name: 'Add a choice' }).click();
    await form.getByLabel(`Choice ${i + 1}`, { exact: true }).fill(v);
  }
  await expect(form).toContainText('sent as a menu');
  await form.getByTestId('send-choices').click();
  await expect(ours.filter({ hasText: 'Which area?' }).getByTestId('interactive')).toContainText('Choose one');

  await theirs.hover();
  await page.getByRole('button', { name: 'React to this message' }).filter({ visible: true }).first().click();
  await page.getByRole('menuitem', { name: 'React with 👍' }).click();
  await expect(theirs.getByTestId('reactions')).toContainText('👍');

  const toggle = page.getByTestId('bot-toggle').filter({ visible: true });
  await toggle.click();
  await expect(toggle).toHaveText(/Resume bot/);
});
