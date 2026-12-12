import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M9 leases: an agent creates a lease from a rental listing (landlord from the property owners, seeded tenant),
// accounts records the deposit, the tenant moves out, accounts refunds with a UTR and shares the statement with
// the tenant and landlord on mock WhatsApp. The renewal board and a renewal draft from a seeded lease due for
// renewal. Needs the demo seed. Cleans up after itself.

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

const created: string[] = [];

async function cleanup(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await db(async (sql) => {
    await sql.begin(async (t) => {
      await t`set local session_replication_role = replica`;
      await t`delete from deposit_ledger_entries where lease_id = any(${ids}::uuid[])`;
    });
    await sql`delete from tasks where lease_id = any(${ids}::uuid[])`;
    await sql`delete from activities where subject_type = 'lease' and subject_id = any(${ids}::uuid[])`;
    await sql`delete from rent_schedules where lease_id = any(${ids}::uuid[])`;
    await sql`delete from lease_parties where lease_id = any(${ids}::uuid[])`;
    const parents = (await sql`select renewed_from_lease_id as p from leases where id = any(${ids}::uuid[]) and renewed_from_lease_id is not null`).map((r) => r.p as string);
    await sql`delete from leases where id = any(${ids}::uuid[])`;
    if (parents.length) await sql`update leases set renewal_status = 'due_60' where id = any(${parents}::uuid[]) and renewal_status = 'in_negotiation'`;
  });
}

test.afterAll(async () => {
  await cleanup(created);
});

test.describe.configure({ mode: 'serial' });

test('agent creates a lease, accounts takes the deposit, refunds it with a UTR and shares the statement', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const utr = `UTR E2E${Date.now() % 1_000_000}`;
  const pick = await db(async (sql) => {
    const [l] = await sql`
      select l.code, c.full_name as owner from listings l join property_owners po on po.property_id = l.property_id and po.deleted_at is null
      join contacts c on c.id = po.contact_id
      where l.deleted_at is null and l.listing_type = 'rent' and l.status = 'available' and l.rent_paise_monthly is not null
        and not exists (select 1 from leases x where x.property_id = l.property_id)
      order by l.code limit 1`;
    const [t] = await sql`select full_name from contacts where primary_phone like '+91900009%' and deleted_at is null and 'tenant' = any(roles) order by primary_phone limit 1`;
    return { code: l!.code as string, owner: l!.owner as string, tenant: t!.full_name as string };
  });

  await login(page, DEMO_USERS.agent);
  await page.goto('/app/leases');
  await expect(page.getByTestId('leases-table').filter({ visible: true })).toBeVisible();
  await page.getByTestId('new-lease').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/app\/leases\/new/);
  const form = page.getByTestId('lease-form').filter({ visible: true });
  await form.getByTestId('listing-search').fill(pick.code);
  await form.getByRole('option', { name: new RegExp(pick.code) }).first().click();
  await expect(form.getByTestId('picked-listing')).toContainText(pick.code);
  await expect(form.getByTestId('rent')).not.toHaveValue('');
  await form.getByTestId('landlord-search').click();
  await form.getByRole('option', { name: new RegExp(`${pick.owner}.*Owner of this property`) }).first().click();
  await form.getByTestId('tenant-search').fill(pick.tenant);
  await form.getByRole('option', { name: new RegExp(pick.tenant) }).first().click();
  await form.getByTestId('deposit').fill('2,40,000');
  await expect(form.getByTestId('escalation-table')).toBeVisible();
  await form.getByTestId('create-lease').click();
  await expect(page).toHaveURL(/\/app\/leases\/[0-9a-f-]{36}$/);
  const leaseId = page.url().split('/').pop()!;
  created.push(leaseId);
  await expect(page.getByTestId('lease-code').filter({ visible: true })).toHaveText(/^LS-\d+$/);
  await expect(page.getByTestId('lease-status').filter({ visible: true }).first()).toHaveText('Active');
  await expect(page.getByTestId('lease-parties').filter({ visible: true })).toContainText(pick.tenant);
  await expect(page.getByTestId('rent-schedule').filter({ visible: true }).locator('tbody tr')).toHaveCount(11);
  // Agents can see the deposit but not move it.
  await expect(page.getByTestId('deposit-receive').filter({ visible: true })).toHaveCount(0);

  // Accounts records the deposit in a second browser.
  const ctx = await browser.newContext();
  const acc = await ctx.newPage();
  await login(acc, 'accounts@example.com');
  await acc.goto(`/app/leases/${leaseId}`);
  await acc.getByTestId('deposit-receive').filter({ visible: true }).click();
  await expect(acc.getByTestId('deposit-amount')).toHaveValue('240000');
  await acc.getByTestId('deposit-reference').fill('UTR E2E111');
  await acc.getByTestId('deposit-save').click();
  await expect(acc.getByTestId('ledger-row').filter({ visible: true })).toHaveCount(1);
  await expect(acc.getByTestId('deposit-held-us').filter({ visible: true })).toHaveText('₹2,40,000');

  // Tenant moves out: refund without a UTR is refused, with a UTR it settles.
  await db((sql) => sql`update leases set status = 'expired' where id = ${leaseId}`);
  await acc.reload();
  await acc.getByTestId('deposit-refund').filter({ visible: true }).click();
  await acc.getByTestId('deposit-save').click();
  await expect(acc.getByTestId('deposit-error')).toContainText('UTR');
  await acc.getByTestId('deposit-reference').fill(utr);
  await acc.getByTestId('deposit-save').click();
  await expect(acc.getByTestId('deposit-settled').filter({ visible: true })).toBeVisible();
  await expect(acc.getByTestId('ledger-row').filter({ visible: true })).toHaveCount(2);

  await acc.getByTestId('deposit-share').filter({ visible: true }).click();
  await expect(acc.getByText(/Statement sent on WhatsApp to the/).first()).toBeVisible();
  const sent = await db((sql) => sql`
    select m.body from activities a join messages m on m.id = a.ref_id
    where a.subject_type = 'lease' and a.subject_id = ${leaseId} and a.type = 'deposit_event' and a.ref_table = 'messages'
      and m.direction = 'outbound' and m.body like ${`%${utr}%`}`);
  expect(sent.length).toBe(2);
  await expect(acc.getByTestId('lease-activity').filter({ visible: true })).toContainText('Deposit statement sent to the tenant');

  // Receipt page.
  await acc.getByTestId('ledger-row').filter({ visible: true }).first().getByRole('link').click();
  await expect(acc.getByTestId('deposit-receipt').filter({ visible: true })).toContainText('₹2,40,000');
  await ctx.close();
});

test('renewal board shows leases due in 90, 60 and 30 days, and a renewal is drafted at the new rent', async ({ page }) => {
  const due = await db(async (sql) => {
    const [r] = await sql`
      select ls.id, ls.code from leases ls join users u on u.id = ls.agent_user_id
      where ls.status = 'active' and ls.renewal_status = 'due_60' and u.email = 'asha@example.com'
        and not exists (select 1 from leases x where x.renewed_from_lease_id = ls.id)
      order by ls.end_date limit 1`;
    return r ? { id: r.id as string, code: r.code as string } : null;
  });
  test.skip(!due, 'no seeded due_60 lease for asha');
  await login(page, DEMO_USERS.agent);
  await page.goto('/app/leases/renewals');
  const board = page.getByTestId('renewal-board').filter({ visible: true });
  await expect(board).toBeVisible();
  for (const c of ['due_90', 'due_60', 'due_30']) await expect(board.getByTestId(`renewal-col-${c}`).getByTestId('renewal-card').first()).toBeVisible();
  await board.getByTestId('renewal-card').filter({ hasText: due!.code }).click();
  await expect(page).toHaveURL(new RegExp(`/app/leases/${due!.id}`));
  const panel = page.getByTestId('renewal-panel').filter({ visible: true });
  await panel.getByTestId('renewal-pct').fill('8');
  const expected = (await panel.getByTestId('renewal-rent').textContent())!.replace(' a month', '');
  await panel.getByTestId('create-renewal').click();
  await expect(page).not.toHaveURL(new RegExp(`/app/leases/${due!.id}$`));
  const renewalId = page.url().split('/').pop()!;
  created.push(renewalId);
  await expect(page.getByTestId('lease-status').filter({ visible: true }).first()).toHaveText('Draft');
  await expect(page.getByTestId('lease-terms').filter({ visible: true })).toContainText(expected);
  await expect(page.getByText(`Renewal of ${due!.code}`, { exact: true }).filter({ visible: true })).toBeVisible();
});
