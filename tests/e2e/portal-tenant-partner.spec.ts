// M13 lane B: tenant/buyer and partner portals on a phone.
//   1. A tenant in their renewal window signs in with a code, sees their lease, rent and deposit, raises a repair
//      that shows up straight away, answers the renewal, and opens the shortlist and payments tabs.
//   2. A buyer sees their booking and demands; their own demand letter opens as a PDF, another buyer's does not.
//   3. A partner sees co-broke listings, registers a new client (protected for 60 days), gets "already yours" for the
//      same client, and sees the passbook.
import { devices, expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const { defaultBrowserType: _b, ...pixel } = devices['Pixel 7'];
void _b;
test.use({ ...pixel });

const clientPhone = `90000 7${String(Date.now()).slice(-4)}`;
const touched: { leaseId?: string; renewal?: string; repairTitle?: string } = {};

async function signIn(page: Page, path: string, phone: string) {
  await page.goto(path);
  await expect(page).toHaveURL(/\/portal\/login/);
  await page.getByLabel('Mobile number').fill(phone.replace(/\D/g, '').slice(-10));
  await page.getByRole('button', { name: 'Send code' }).click();
  const dev = page.getByTestId('portal-dev-code');
  await expect(dev).toBeVisible();
  const code = ((await dev.textContent()) ?? '').match(/\d{6}/)![0];
  await page.getByLabel('6 digit code').fill(code);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.afterAll(async () => {
  if (touched.leaseId) {
    await sql`update leases set renewal_status = ${touched.renewal!} where id = ${touched.leaseId}`;
    await sql`delete from tasks where lease_id = ${touched.leaseId} and source = 'tenant_portal'`;
    const reps = await sql`select id from maintenance_requests where lease_id = ${touched.leaseId} and title = ${touched.repairTitle ?? ''}`;
    for (const r of reps) {
      await sql`delete from activities where ref_id = ${r.id}`;
      await sql`delete from notifications where entity_id = ${r.id}`;
      await sql`delete from maintenance_requests where id = ${r.id}`;
    }
  }
  const cs = await sql`select id from contacts where phone_normalized = ${clientPhone.replace(/\D/g, '')}`;
  for (const c of cs) {
    const leads = await sql`select id from leads where contact_id = ${c.id}`;
    await sql`delete from partner_registrations where contact_id = ${c.id}`;
    for (const l of leads) {
      for (const t of ['tasks', 'activities', 'utm_touches', 'lead_enquiries', 'assignment_log', 'stage_history', 'lead_scores', 'matches']) {
        await sql`delete from ${sql(t)} where lead_id = ${l.id}`.catch(() => {});
      }
      await sql`delete from leads where id = ${l.id}`;
    }
    await sql`update contacts set deleted_at = now() where id = ${c.id}`;
  }
  await sql.end();
});

test('tenant signs in, sees the lease, raises a repair and answers the renewal', async ({ page }) => {
  test.setTimeout(90_000);
  const [t] = await sql<{ phone: string; lease_id: string; code: string; rs: string; first: string }[]>`
    select c.primary_phone as phone, l.id as lease_id, l.code, l.renewal_status::text as rs, coalesce(c.first_name, split_part(c.full_name, ' ', 1)) as first
    from lease_parties lp join leases l on l.id = lp.lease_id join contacts c on c.id = lp.contact_id
    where lp.role = 'licensee' and l.status = 'active' and l.renewal_status in ('due_90', 'due_60', 'due_30') and c.primary_phone is not null
      and not exists (select 1 from property_owners po where po.contact_id = c.id)
    order by random() limit 1`;
  touched.leaseId = t!.lease_id;
  touched.renewal = t!.rs;
  touched.repairTitle = `Geyser not heating ${Date.now() % 10000}`;

  await signIn(page, '/portal/tenant', t!.phone);
  await expect(page).toHaveURL(/\/portal\/tenant$/);
  const lease = page.locator(`[data-testid="tenant-lease"][data-code="${t!.code}"]`);
  await expect(lease).toBeVisible();
  await expect(lease.getByTestId('tenant-deposit')).toContainText('₹');
  await expect(lease.getByTestId('tenant-renewal')).toContainText('Suggested terms');
  await expect(page.getByTestId('portal-menu')).toContainText(t!.first);

  // Repairs tab: raise one, it lists at once.
  const t0 = Date.now();
  await page.getByRole('navigation', { name: 'Portal' }).filter({ visible: true }).getByRole('link', { name: 'Repairs' }).click();
  await expect(page.getByTestId('repair-form')).toBeVisible();
  console.log(`[portal e2e] home to repairs: ${Date.now() - t0} ms`);
  await page.getByLabel('What needs fixing?').fill(touched.repairTitle);
  await page.getByLabel('How urgent?').selectOption('high');
  await page.getByTestId('repair-submit').click();
  await expect(page.getByTestId('repair-row').filter({ hasText: touched.repairTitle })).toBeVisible({ timeout: 10_000 });
  const [rep] = await sql`select assigned_user_id from maintenance_requests where lease_id = ${t!.lease_id} and title = ${touched.repairTitle}`;
  expect(rep!.assigned_user_id).not.toBeNull();

  // Back home: answer the renewal.
  await page.goto('/portal/tenant'); // the dev-only Next.js indicator covers the Home tab on phones
  await lease.getByTestId('renew-yes').click();
  await expect(lease.getByTestId('tenant-renewal')).toHaveAttribute('data-status', 'in_negotiation', { timeout: 10_000 });
  await expect(lease.getByTestId('renew-yes')).toHaveCount(0);
  const [task] = await sql`select count(*)::int as n from tasks where lease_id = ${t!.lease_id} and source = 'tenant_portal'`;
  expect(task!.n).toBe(1);

  // Shortlist and payments render.
  await page.getByRole('navigation', { name: 'Portal' }).filter({ visible: true }).getByRole('link', { name: 'Shortlist' }).click();
  await expect(page.getByTestId('shortlist-item').first()).toBeVisible();
  await page.getByRole('navigation', { name: 'Portal' }).filter({ visible: true }).getByRole('link', { name: 'Payments' }).click();
  await expect(page.locator(`[data-testid="tenant-rent"][data-code="${t!.code}"]`)).toBeVisible();
  await expect(page.getByTestId('tenant-deposit-card').first()).toContainText('Agreed');
  // No other tenant's lease anywhere.
  const [other] = await sql<{ code: string }[]>`select code from leases where status = 'active' and id <> ${t!.lease_id} limit 1`;
  await expect(page.getByText(other!.code)).toHaveCount(0);
});

test('buyer sees the booking and demands; only their own demand letter opens', async ({ page }) => {
  test.setTimeout(90_000);
  const [b] = await sql<{ phone: string; code: string; booking_id: string }[]>`
    select c.primary_phone as phone, b.code, b.id as booking_id from booking_applicants ba join bookings b on b.id = ba.booking_id join contacts c on c.id = ba.contact_id
    where b.status = 'confirmed' and c.primary_phone is not null and exists (select 1 from demands d where d.booking_id = b.id and d.status not in ('draft', 'cancelled'))
      and not exists (select 1 from property_owners po where po.contact_id = c.id)
      and not exists (select 1 from lease_parties lp where lp.contact_id = c.id)
    order by random() limit 1`;
  await signIn(page, '/portal/tenant/payments', b!.phone);
  await expect(page).toHaveURL(/\/portal\/tenant\/payments$/);
  const block = page.locator(`[data-testid="buyer-demands"][data-code="${b!.code}"]`);
  await expect(block).toBeVisible();
  await expect(block.getByTestId('buyer-demand').first()).toBeVisible();

  const [own] = await sql<{ id: string }[]>`select id from demands where booking_id = ${b!.booking_id} and status not in ('draft', 'cancelled') limit 1`;
  const res = await page.request.get(`/portal/tenant/pdf/demand/${own!.id}`);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('application/pdf');
  const [foreign] = await sql<{ id: string }[]>`
    select d.id from demands d where d.booking_id <> ${b!.booking_id}
      and not exists (select 1 from booking_applicants ba join bookings bb on bb.id = ba.booking_id where bb.id = d.booking_id and ba.contact_id in (select contact_id from booking_applicants where booking_id = ${b!.booking_id}))
    limit 1`;
  expect((await page.request.get(`/portal/tenant/pdf/demand/${foreign!.id}`)).status()).toBe(404);

  await page.goto('/portal/tenant'); // the dev-only Next.js indicator covers the Home tab on phones
  await expect(page.locator(`[data-testid="buyer-booking"][data-code="${b!.code}"]`)).toBeVisible();
});

test('partner registers a client, gets protection, and sees listings and passbook', async ({ page }) => {
  test.setTimeout(90_000);
  const [p] = await sql<{ phone: string; firm: string }[]>`
    select c.primary_phone as phone, p.firm_name as firm from partners p join contacts c on c.id = p.contact_id
    where p.deleted_at is null and p.portal_enabled and c.primary_phone is not null order by random() limit 1`;
  await signIn(page, '/portal/partner', p!.phone);
  await expect(page).toHaveURL(/\/portal\/partner$/);
  await expect(page.getByText(p!.firm).first()).toBeVisible();

  await page.getByRole('navigation', { name: 'Portal' }).filter({ visible: true }).getByRole('link', { name: 'Listings' }).click();
  const first = page.getByTestId('cobroke-listing').first();
  await expect(first).toBeVisible();
  const n = await page.getByTestId('cobroke-listing').count();
  expect(n).toBeGreaterThanOrEqual(8);
  // Owner phones never reach the partner page.
  const html = await page.content();
  expect(html).not.toMatch(/\+91\s?90000\s?1\d{4}/);

  await first.getByRole('link', { name: 'Register a client for this' }).click();
  await expect(page).toHaveURL(/\/portal\/partner\/clients\?listing=/);
  const form = page.getByTestId('register-form');
  await form.getByLabel('Client name').fill('Test Partner Client');
  await form.getByLabel('Client mobile').fill(clientPhone);
  await page.getByTestId('register-consent').click();
  await page.getByTestId('register-submit').click();
  await expect(page.getByTestId('register-result')).toHaveAttribute('data-status', 'accepted', { timeout: 15_000 });
  await expect(page.getByTestId('register-result')).toContainText('protected for you until');
  await expect(page.getByTestId('registration-row').filter({ hasText: 'Test Partner Client' }).first()).toHaveAttribute('data-outcome', 'accepted');

  // Same client again: already yours.
  await form.getByLabel('Client name').fill('Test Partner Client');
  await form.getByLabel('Client mobile').fill(clientPhone);
  await page.getByTestId('register-consent').click();
  await page.getByTestId('register-submit').click();
  await expect(page.getByTestId('register-result')).toHaveAttribute('data-status', 'already_yours', { timeout: 15_000 });

  await page.getByRole('navigation', { name: 'Portal' }).filter({ visible: true }).getByRole('link', { name: 'Passbook' }).click();
  await expect(page.getByTestId('passbook-due')).toBeVisible();
});
