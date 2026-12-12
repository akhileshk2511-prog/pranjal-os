// M13 lane A: owner portal on a phone.
//   1. A signed out owner opening /portal/owner/lease is sent to the portal sign in, gets a code (mock SMS, shown on
//      screen in test mode), signs in and lands back on the lease page with the deposit statement.
//   2. Home shows their listings with counters; a listing shows offers, visits with shared feedback and enquiries
//      with prospects masked (no phone numbers anywhere in the page).
//   3. Another owner's listing is not found. A staff cookie does not open the portal. Sign out ends the session.
import { devices, expect, test } from '@playwright/test';
import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const { defaultBrowserType: _b, ...pixel } = devices['Pixel 7'];
void _b;
test.use({ ...pixel });

let owner: { contactId: string; phone: string; first: string } = { contactId: '', phone: '', first: '' };
let otherCode = '';

test.beforeAll(async () => {
  // A random owner each run, so repeated runs do not trip the per number code limit.
  const [o] = await sql<{ id: string; phone: string; first: string }[]>`
    select c.id, c.primary_phone as phone, coalesce(c.first_name, split_part(c.full_name, ' ', 1)) as first
    from portal_users pu join contacts c on c.id = pu.contact_id
    where pu.kind = 'owner' and pu.deleted_at is null and pu.is_active
      and exists (select 1 from lease_parties lp join leases ls on ls.id = lp.lease_id where lp.contact_id = c.id and lp.role = 'licensor' and ls.status <> 'draft')
      and exists (select 1 from property_owners po join listings l on l.property_id = po.property_id join lead_enquiries e on e.listing_id = l.id where po.contact_id = c.id)
    order by random() limit 1`;
  owner = { contactId: o!.id, phone: o!.phone, first: o!.first };
  const [other] = await sql<{ code: string }[]>`
    select l.code from listings l where l.deleted_at is null
      and l.property_id not in (select property_id from property_owners where contact_id = ${owner.contactId})
      and l.property_id not in (select property_id from mandates where owner_contact_id = ${owner.contactId}) limit 1`;
  otherCode = other!.code;
});

test.afterAll(async () => {
  await sql.end();
});

test('owner signs in with a code, sees lease, listings, masked enquiries, and signs out', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('/portal/owner/lease');
  await expect(page).toHaveURL(/\/portal\/login\?next=%2Fportal%2Fowner%2Flease/);
  await page.getByLabel('Mobile number').fill(owner.phone.slice(3));
  await page.getByRole('button', { name: 'Send code' }).click();
  const dev = page.getByTestId('portal-dev-code');
  await expect(dev).toBeVisible();
  const code = ((await dev.textContent()) ?? '').match(/\d{6}/)![0];
  // A wrong code first.
  await page.getByLabel('6 digit code').fill(code === '000000' ? '111111' : '000000');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('portal-login-error')).toContainText('not right');
  await page.getByLabel('6 digit code').fill(code);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/portal\/owner\/lease$/);
  const lease = page.getByTestId('owner-lease').filter({ visible: true }).first();
  await expect(lease).toBeVisible();
  await expect(lease.getByTestId('owner-deposit')).toContainText('Agreed');
  await expect(lease.getByTestId('owner-rent')).toBeVisible();
  await expect(page.getByTestId('portal-menu').filter({ visible: true })).toContainText(owner.first);

  // Home, from the bottom tab bar.
  const t0 = Date.now();
  await page.getByRole('navigation', { name: 'Portal' }).filter({ visible: true }).getByRole('link', { name: 'My listings' }).click({ force: true }); // the dev tools badge can sit over the tab
  await expect(page.getByTestId('owner-listings').filter({ visible: true })).toBeVisible();
  console.log(`[portal e2e] lease to listings: ${Date.now() - t0} ms`);
  await expect(page.getByTestId('owner-stat-enquiries').filter({ visible: true })).toBeVisible();

  // The listing with the most enquiries.
  const [busiest] = await sql<{ code: string }[]>`
    select l.code from property_owners po join listings l on l.property_id = po.property_id and l.deleted_at is null
    where po.contact_id = ${owner.contactId}
    order by (select count(*) from lead_enquiries e where e.listing_id = l.id) desc limit 1`;
  await page.locator(`[data-testid="owner-listing"][data-code="${busiest!.code}"]`).click();
  await expect(page.getByTestId('owner-listing-title').filter({ visible: true })).toBeVisible();
  const enquiries = page.getByTestId('owner-enquiry').filter({ visible: true });
  await expect(enquiries.first()).toBeVisible();
  await expect(enquiries.first()).toContainText(/^\S+( [A-Z]\.)?/);
  // The visible page only (Next keeps earlier routes hidden in the DOM, such as the sign in form with the owner's own number).
  const html = await page.getByTestId('portal-shell').filter({ visible: true }).innerHTML();
  expect(html).not.toMatch(/\+91\s?\d{5}\s?\d{5}/);
  expect(html).not.toMatch(/\b9\d{9}\b/);
  await expect(page.getByTestId('owner-visits').filter({ visible: true })).toBeVisible();
  await expect(page.getByTestId('owner-offers').filter({ visible: true })).toBeVisible();

  // Another owner's listing.
  // The page streams, so the status is already sent; the not found screen replaces the listing.
  await page.goto(`/portal/owner/listings/${otherCode}`);
  await expect(page.getByText(/not found|404|could not find/i).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByTestId('owner-listing-title').filter({ visible: true })).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toContain(otherCode);

  // A made up portal cookie is not a session.
  const other = await context.browser()!.newContext();
  await other.addCookies([{ name: 'pos_portal', value: 'forged.value', url: page.url() }]);
  const p2 = await other.newPage();
  await p2.goto(new URL('/portal/owner', page.url()).toString());
  await expect(p2).toHaveURL(/\/portal\/login/);
  await other.close();

  // Sign out.
  await page.goto('/portal/owner');
  await page.getByTestId('portal-menu').filter({ visible: true }).click();
  await page.getByTestId('portal-sign-out').click();
  await expect(page).toHaveURL(/\/portal\/login/);
  await page.goto('/portal/owner');
  await expect(page).toHaveURL(/\/portal\/login/);
  const [audit] = await sql<{ n: number }[]>`
    select count(*)::int as n from audit_logs a join portal_users pu on pu.id = a.actor_id
    where pu.contact_id = ${owner.contactId} and a.actor_type = 'portal_user' and a.action in ('login', 'logout') and a.created_at > now() - interval '5 minutes'`;
  expect(audit!.n).toBeGreaterThanOrEqual(2);
});

test('sign in page refuses a malformed number and unknown numbers get no code', async ({ page }) => {
  await page.goto('/portal/login');
  await page.getByLabel('Mobile number').fill('12345');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByTestId('portal-login-error')).toContainText('10 digit');
  await page.getByLabel('Mobile number').fill(`900009${String(Date.now()).slice(-4)}`); // unknown, fresh each run
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByTestId('portal-login-code')).toBeVisible();
  await expect(page.getByTestId('portal-dev-code')).toHaveCount(0);
});
