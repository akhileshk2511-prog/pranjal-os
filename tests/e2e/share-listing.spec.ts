// M7 lane B: an agent shares two matched listings on WhatsApp (tracked links), the lead opens one in a separate
// browser, the agent gets a live toast and the timeline gets "opened". Then a manager broadcasts an approved
// template to 20 tagged contacts and the one who opted out is skipped.
// Needs the worker running (pnpm dev runs it). Fake numbers +91 9000 XXXXX9 (mock: delivered and read, no reply).
import { expect, test } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const stamp = String(Date.now()).slice(-4);
const contactIds: string[] = [];
const leadIds: string[] = [];
let tagId = '';

async function makeContact(i: number, opts: { lead?: boolean; ownerEmail?: string; first: string }) {
  const [org] = await sql`select id from organisations where slug = 'pranjal-properties' limit 1`;
  const phone = `+919${stamp}${String(i).padStart(4, '0')}9`;
  const [c] = await sql`insert into contacts (organisation_id, full_name, first_name, primary_phone, phone_normalized)
    values (${org!.id}, ${`${opts.first} E2E${stamp}`}, ${opts.first}, ${phone}, ${phone.slice(-10)}) returning id`;
  contactIds.push(c!.id as string);
  await sql`insert into contact_consents (organisation_id, contact_id, purpose, status, source) values
    (${org!.id}, ${c!.id}, 'marketing', 'granted', 'e2e:m7b'), (${org!.id}, ${c!.id}, 'whatsapp', 'granted', 'e2e:m7b')`;
  let leadId: string | null = null;
  let code: string | null = null;
  if (opts.lead) {
    const [stage] = await sql`select s.id, s.pipeline_id from stages s join pipelines p on p.id = s.pipeline_id where p.organisation_id = ${org!.id} order by p.created_at, s.position limit 1`;
    const [src] = await sql`select id from lead_sources where organisation_id = ${org!.id} limit 1`;
    const [owner] = await sql`select id from users where email = ${opts.ownerEmail ?? DEMO_USERS.agent}`;
    code = `E2E-${stamp}-${i}`;
    const [l] = await sql`insert into leads (organisation_id, code, contact_id, pipeline_id, stage_id, source_id, intent, owner_user_id, status)
      values (${org!.id}, ${code}, ${c!.id}, ${stage!.pipeline_id}, ${stage!.id}, ${src!.id}, 'rent', ${owner!.id}, 'open') returning id`;
    leadId = l!.id as string;
    leadIds.push(leadId);
  }
  return { orgId: org!.id as string, contactId: c!.id as string, phone, leadId, code };
}

test.afterAll(async () => {
  if (contactIds.length) {
    const b = (await sql`select distinct broadcast_id from broadcast_recipients where contact_id = any(${contactIds}::uuid[])`).map((r) => r.broadcast_id as string);
    await sql`delete from tracked_link_events where link_id in (select id from tracked_links where contact_id = any(${contactIds}::uuid[]))`;
    await sql`update messages set tracked_link_id = null where contact_id = any(${contactIds}::uuid[])`;
    await sql`delete from tracked_links where contact_id = any(${contactIds}::uuid[])`;
    await sql`delete from broadcast_recipients where contact_id = any(${contactIds}::uuid[])`;
    if (b.length) await sql`update broadcasts set deleted_at = now() where id = any(${b}::uuid[])`;
    await sql`delete from messages where contact_id = any(${contactIds}::uuid[])`;
    await sql`delete from conversations where contact_id = any(${contactIds}::uuid[])`;
    await sql`delete from activities where contact_id = any(${contactIds}::uuid[]) or lead_id = any(${leadIds}::uuid[])`;
    await sql`delete from segment_members where contact_id = any(${contactIds}::uuid[])`;
    await sql`delete from matches where lead_id = any(${leadIds}::uuid[])`;
    await sql`delete from tasks where lead_id = any(${leadIds}::uuid[])`;
    await sql`delete from leads where id = any(${leadIds}::uuid[])`;
    await sql`delete from suppression_list where source = 'e2e:m7b'`;
    await sql`delete from taggings where entity_id = any(${contactIds}::uuid[])`;
    await sql`update contacts set deleted_at = now(), primary_phone = null where id = any(${contactIds}::uuid[])`;
  }
  if (tagId) await sql`update tags set deleted_at = now() where id = ${tagId}`;
  await sql.end();
});

test('agent shares matched listings on WhatsApp; the lead opens one and the agent sees it live', async ({ page, browser }) => {
  const lead = await makeContact(0, { lead: true, first: 'Kiran' });
  const listings = await sql`select id, title from listings where organisation_id = ${lead.orgId} and status = 'available' and deleted_at is null order by is_published desc, code limit 2`;
  for (const l of listings) {
    await sql`insert into matches (organisation_id, listing_id, lead_id, score, band, reasons) values (${lead.orgId}, ${l.id}, ${lead.leadId}, 82, 'good', '[{"code":"area","label":"In preferred area","delta":10,"kind":"plus"}]'::jsonb)`;
  }

  await login(page, DEMO_USERS.agent);
  await page.goto(`/app/matches?lead=${lead.code}`);
  const rows = page.getByTestId('match-row').filter({ visible: true });
  await expect(rows).toHaveCount(2);
  for (let i = 0; i < 2; i++) await rows.nth(i).getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Share 2' }).filter({ visible: true }).click();
  const dialog = page.getByTestId('share-dialog');
  await expect(dialog.getByRole('radio', { name: 'WhatsApp' })).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('region', { name: /Notifications/ }).getByText('Shared', { exact: true })).toBeVisible();
  await expect(rows.first().getByText('Shared')).toBeVisible();

  const links = await sql`select code, open_count from tracked_links where lead_id = ${lead.leadId} order by created_at`;
  expect(links).toHaveLength(2);
  const [msg] = await sql`select body, channel, status from messages where lead_id = ${lead.leadId} order by created_at desc limit 1`;
  expect(msg!.channel).toBe('whatsapp');
  expect(String(msg!.body)).toContain(`/s/${links[1]!.code}`);

  // The lead opens the first link on their phone: no session, separate browser context.
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phone = await other.newPage();
  await phone.goto(`/s/${links[0]!.code}`);
  await expect(phone.getByTestId('shared-listing')).toBeVisible();
  await expect(phone.getByText('shared by', { exact: false })).toBeVisible();

  // The agent gets a live toast without reloading.
  await expect(page.getByText(/Kiran E2E\d+ opened your share/)).toBeVisible({ timeout: 15_000 });
  await expect
    .poll(async () => (await sql`select count(*)::int as n from activities where lead_id = ${lead.leadId} and type = 'listing_opened'`)[0]!.n, { timeout: 10_000 })
    .toBe(1);
  const [opened] = await sql`select open_count from tracked_links where code = ${links[0]!.code}`;
  expect(opened!.open_count).toBe(1);

  // Reloading the shared page in the same tab does not count a second open.
  await phone.reload();
  await expect(phone.getByTestId('shared-listing')).toBeVisible();
  await phone.waitForTimeout(800);
  expect((await sql`select open_count from tracked_links where code = ${links[0]!.code}`)[0]!.open_count).toBe(1);
  await other.close();
});

test('broadcast to 20 tagged contacts skips the one who opted out', async ({ page }) => {
  test.setTimeout(90_000);
  const [org] = await sql`select id from organisations where slug = 'pranjal-properties' limit 1`;
  const tagName = `E2E broadcast ${stamp}`;
  const [t] = await sql`insert into tags (organisation_id, name, scope) values (${org!.id}, ${tagName}, 'contact') returning id`;
  tagId = t!.id as string;
  const people = [];
  for (let i = 1; i <= 20; i++) people.push(await makeContact(i, { first: `Bc${i}` }));
  for (const p of people) await sql`insert into taggings (organisation_id, tag_id, entity_type, entity_id) values (${org!.id}, ${tagId}, 'contact', ${p.contactId})`;
  await sql`insert into suppression_list (organisation_id, channel, value, reason, source) values (${org!.id}, 'whatsapp', ${people[19]!.phone}, 'opt_out', 'e2e:m7b')`;

  await login(page, DEMO_USERS.director);
  await page.goto('/app/broadcasts/new');
  await page.getByLabel('Name').fill(`E2E broadcast ${stamp}`);
  await page.getByLabel('Template').selectOption({ label: 'new_listing_alert (marketing)' });
  await page.getByRole('radio', { name: 'Tagged contacts' }).click();
  await page.getByRole('checkbox', { name: `${tagName} (20)` }).check();
  await expect(page.getByTestId('audience-count')).toContainText('19');
  await expect(page.getByTestId('audience-count')).toContainText('of 20');
  await expect(page.getByTestId('audience-skips')).toContainText('Opted out');
  await page.getByRole('button', { name: 'Send to 19' }).click();

  await expect(page).toHaveURL(/\/app\/broadcasts\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('broadcast-status')).toHaveText('completed', { timeout: 30_000 });
  await expect(page.locator('[data-stat="sent"]')).toHaveText('19');
  await expect(page.locator('[data-stat="skipped"]')).toHaveText('1');
  const skipped = page.getByTestId('recipient-rows').locator('tr[data-status="skipped"]');
  await expect(skipped).toHaveCount(1);
  await expect(skipped).toContainText('Bc20');
  await expect(skipped).toContainText('Opted out');
  const [n] = await sql`select count(*)::int as n from messages where contact_id = any(${contactIds}::uuid[]) and broadcast_id is not null`;
  expect(n!.n).toBe(19);
});
