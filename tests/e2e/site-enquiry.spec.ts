// Lane S2: public listing page to CRM lead. JSON-LD, an enquiry with UTM params, the lead with source,
// touch and activity, and the WhatsApp click-through. Uses a fake +91 90000 8XXXX number and cleans up.
import { expect, test } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_USERS, login } from './fixtures';

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://pranjal:pranjal@127.0.0.1:5432/pranjal_os', { max: 1 });
const phone = `90000${8}${String(Date.now()).slice(-4)}`;

// contact_consents is append-only (DPDP audit trail), so the test contact is soft-deleted, not removed.
async function cleanup() {
  const leads = await sql<{ id: string; contact_id: string }[]>`
    select l.id, l.contact_id from leads l join contacts c on c.id = l.contact_id where c.phone_normalized = ${phone}`;
  for (const l of leads) {
    await sql`delete from activities where lead_id = ${l.id}`;
    await sql`delete from utm_touches where lead_id = ${l.id}`;
    await sql`delete from lead_enquiries where lead_id = ${l.id}`;
    await sql`delete from tasks where lead_id = ${l.id}`;
    await sql`delete from leads where id = ${l.id}`;
  }
  await sql`update contacts set deleted_at = now() where phone_normalized = ${phone}`;
}

test.afterAll(async () => {
  await cleanup();
  await sql.end();
});

test('listing page JSON-LD, enquiry with UTM becomes a website lead, WhatsApp redirects with the code', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [row] = await sql<{ code: string }[]>`
    select l.code from listings l join organisations o on o.id = l.organisation_id and o.slug = 'pranjal-properties'
    where l.is_published and l.deleted_at is null and l.status = 'available' and l.segment = 'residential'
    order by l.code limit 1`;
  expect(row, 'seeded published listing').toBeTruthy();
  const code = row!.code;

  // Any slug ending in the code 308s to the canonical URL; keep the UTM params on our own navigation.
  const res = await request.get(`/property/x/y/old-${code.toLowerCase()}`, { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  const canonical = new URL(res.headers()['location']!, 'http://x').pathname;
  await page.goto(`${canonical}?utm_source=google&utm_campaign=test`);

  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const types = blocks.flatMap((b) => {
    const d = JSON.parse(b) as unknown;
    return (Array.isArray(d) ? d : [d]).map((x) => (x as { '@type': string })['@type']);
  });
  expect(types).toContain('RealEstateListing');
  expect(types).toContain('BreadcrumbList');
  await expect(page.locator('h1')).toBeVisible();

  const form = page.locator('#visit form');
  await form.getByText('Ask a question', { exact: true }).click();
  await form.getByLabel('Name').fill('E2E Visitor');
  await form.getByLabel('Mobile number').fill(phone);
  await form.getByLabel(/I agree that Pranjal Properties/).check();
  await form.getByRole('button', { name: 'Send enquiry' }).click();
  await expect(page.getByTestId('enquiry-success')).toBeVisible({ timeout: 15_000 });

  // The CRM side: the director can sign in, and the lead carries source, UTM and a timeline activity.
  await login(page, DEMO_USERS.director);
  const [lead] = await sql<{ id: string; code: string; source: string }[]>`
    select l.id, l.code, s.key as source from leads l
    join contacts c on c.id = l.contact_id join lead_sources s on s.id = l.source_id
    where c.phone_normalized = ${phone} and l.deleted_at is null`;
  expect(lead?.source).toBe('website');
  const touches = await sql<{ utm_source: string; utm_campaign: string }[]>`select utm_source, utm_campaign from utm_touches where lead_id = ${lead!.id}`;
  expect(touches.some((t) => t.utm_source === 'google' && t.utm_campaign === 'test')).toBe(true);
  const [acts] = await sql<{ n: number }[]>`select count(*)::int as n from activities where lead_id = ${lead!.id}`;
  expect(acts!.n).toBeGreaterThan(0);

  const wa = await request.get(`/api/wa/${code}`, { maxRedirects: 0 });
  expect(wa.status()).toBe(302);
  const target = wa.headers()['location']!;
  expect(target).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
  expect(decodeURIComponent(target)).toContain(code);
});
