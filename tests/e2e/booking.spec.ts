import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M10 lane D (F10.10): book a unit end to end in the browser. Cost sheet, KYC uploads, approval, mock e-sign,
// booking amount with receipt, confirm, send a demand letter, then invoice the firm brokerage and mark it paid.
// Needs the demo seed. Removes what it created afterwards.

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

const created: { bookingId?: string; unitId?: string; invoiceId?: string } = {};

test.afterAll(async () => {
  if (!created.bookingId) return;
  await db(async (sql) => {
    const id = created.bookingId!;
    const pays = (await sql`select id from payments where booking_id = ${id}`).map((r) => r.id as string);
    const invs = (await sql`select distinct invoice_id from commissions where booking_id = ${id} and invoice_id is not null`).map((r) => r.invoice_id as string);
    const media = [
      ...(await sql`select media_id as id from kyc_documents where booking_id = ${id}`),
      ...(await sql`select pdf_media_id as id from demands where booking_id = ${id} and pdf_media_id is not null`),
    ].map((r) => r.id as string);
    const payouts = (await sql`select payout_id from commissions where booking_id = ${id} and payout_id is not null`).map((r) => r.payout_id as string);
    await sql`delete from receipts where payment_id = any(${pays}::uuid[])`;
    await sql`delete from payments where id = any(${pays}::uuid[])`;
    await sql`delete from demands where booking_id = ${id}`;
    await sql`delete from commissions where booking_id = ${id}`;
    await sql`delete from payouts where id = any(${payouts}::uuid[])`;
    await sql`delete from invoices where id = any(${invs}::uuid[])`;
    await sql`delete from kyc_documents where booking_id = ${id}`;
    await sql`delete from approval_requests where entity_id = ${id}`;
    await sql`delete from audit_logs where entity_id = ${id}`.catch(() => {});
    const [b] = await sql`select cost_sheet_id from bookings where id = ${id}`;
    await sql`delete from bookings where id = ${id}`;
    if (b?.cost_sheet_id) await sql`delete from cost_sheets where id = ${b.cost_sheet_id}`;
    await sql`delete from media where id = any(${media}::uuid[])`;
    if (created.unitId) await sql`update units set status = 'available', hold_by_user_id = null, hold_lead_id = null, hold_expires_at = null where id = ${created.unitId}`;
  });
});

test('book a unit end to end and invoice the brokerage', async ({ page }) => {
  test.setTimeout(120_000);
  const lead = await db(async (sql) => {
    const [r] = await sql<{ code: string }[]>`
      select l.code from leads l join contacts c on c.id = l.contact_id
      where l.deleted_at is null and c.primary_phone is not null and c.primary_email is not null and not c.do_not_contact
        and not exists (select 1 from suppression_list s where s.deleted_at is null and (s.value = c.primary_phone or s.value = c.primary_email or s.value = c.whatsapp_phone))
      order by l.code desc limit 1`;
    return r!;
  });

  await login(page, DEMO_USERS.director);
  await page.goto('/app/bookings/new');
  const unitSelect = page.getByTestId('bk-unit').filter({ visible: true });
  await expect(unitSelect.locator('option').nth(1)).toBeAttached();
  const unitId = await unitSelect.locator('option').nth(1).getAttribute('value');
  await unitSelect.selectOption(unitId!);
  created.unitId = unitId!;
  await expect(page.getByTestId('bk-total').filter({ visible: true })).toContainText('₹');

  await page.getByLabel('Primary applicant').fill(lead.code);
  await page.getByRole('option', { name: new RegExp(lead.code) }).first().click();
  await page.getByTestId('bk-create').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/app\/bookings\/[0-9a-f-]{36}$/);
  created.bookingId = page.url().split('/').pop()!;
  const view = page.getByTestId('booking-view').filter({ visible: true });
  await expect(view).toHaveAttribute('data-booking-status', 'kyc_pending');

  // KYC: PAN and Aadhaar.
  const kyc = page.getByTestId('kyc-upload').filter({ visible: true }).first();
  const file = { name: 'kyc.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') };
  await kyc.getByLabel('Document', { exact: true }).selectOption('pan');
  await kyc.getByLabel('Document number').fill('ABCDE1234F');
  await kyc.getByLabel('File').setInputFiles(file);
  await kyc.getByRole('button', { name: 'Upload' }).click();
  await expect(page.getByTestId('kyc-panel').filter({ visible: true })).toContainText('XXXXXX234F');
  await kyc.getByLabel('Document', { exact: true }).selectOption('aadhaar');
  await kyc.getByLabel('Document number').fill('2345 6789 0123');
  await kyc.getByLabel('File').setInputFiles(file);
  await kyc.getByRole('button', { name: 'Upload' }).click();
  await expect(page.getByTestId('kyc-panel').filter({ visible: true })).toContainText('KYC complete');

  await page.getByTestId('submit-approval').filter({ visible: true }).click();
  await expect(view).toHaveAttribute('data-booking-status', 'pending_approval');
  await page.getByTestId('approve').filter({ visible: true }).click();
  await expect(view).toHaveAttribute('data-booking-status', 'approved');
  await expect(page.getByTestId('esign-panel').filter({ visible: true })).toContainText('Sent');
  await page.getByTestId('mock-sign').filter({ visible: true }).click();
  await expect(page.getByTestId('esign-panel').filter({ visible: true })).toContainText('Signed');

  // Booking amount, then confirm.
  const form = page.getByTestId('payment-form').filter({ visible: true });
  await form.getByLabel('Amount (₹)').fill('500000');
  await form.getByLabel('Reference').fill('NEFTE2E01');
  await page.getByTestId('record-payment').filter({ visible: true }).click();
  await expect(page.getByTestId('payments-table').filter({ visible: true })).toContainText('RC-');
  await page.getByTestId('confirm-booking').filter({ visible: true }).click();
  await expect(view).toHaveAttribute('data-booking-status', 'confirmed');

  // Demand letter on WhatsApp and email (mock adapters).
  await page.getByTestId('send-demand').filter({ visible: true }).first().click();
  await expect(page.getByText(/Sent on (whatsapp and email|email and whatsapp)/).first()).toBeVisible();
  const sent = await db((sql) => sql`select sent_channels from demands where booking_id = ${created.bookingId!} and sent_at is not null`);
  expect(sent.length).toBeGreaterThan(0);

  // Demand PDF renders.
  const pdfHref = await page.getByTestId('schedule-panel').filter({ visible: true }).getByRole('link', { name: /^DM-/ }).first().getAttribute('href');
  const res = await page.request.get(pdfHref!);
  expect(res.headers()['content-type']).toBe('application/pdf');
  expect((await res.body()).subarray(0, 4).toString()).toBe('%PDF');

  // Invoice the firm brokerage, then mark it paid.
  const code = (await page.locator('h1').filter({ visible: true }).textContent())!.replace('Booking ', '').trim();
  await page.goto('/app/commissions');
  const card = page.getByTestId('commission-card').filter({ visible: true }).filter({ hasText: code }).and(page.locator('[data-beneficiary="firm"]'));
  await card.getByLabel('Add to invoice').check();
  await page.getByTestId('create-invoice').filter({ visible: true }).click();
  const toast = page.getByText(/Invoice PP\/\d{2}-\d{2}\/\d{4} issued/).first();
  await expect(toast).toBeVisible();
  const invCode = (await toast.textContent())!.match(/PP\/\d{2}-\d{2}\/\d{4}/)![0];
  await expect(page.locator('[data-column="invoiced"]').filter({ visible: true })).toContainText(code);
  await page.goto('/app/invoices');
  const row = page.getByTestId('invoices-table').filter({ visible: true }).locator('tr').filter({ hasText: invCode });
  await row.getByTestId('invoice-paid').click();
  await expect(row).toContainText('Paid');
  await page.goto('/app/commissions');
  await expect(page.locator('[data-column="paid"]').filter({ visible: true })).toContainText(code);
});

test('money screens load with seeded data for accounts', async ({ page }) => {
  await login(page, 'accounts@example.com');
  for (const [path, heading, testId] of [
    ['/app/bookings', 'Bookings', 'bookings-table'],
    ['/app/bookings/pricing', 'Price lists and payment plans', null],
    ['/app/payments?show=all', 'Payments and demands', 'demands-table'],
    ['/app/commissions', 'Commissions', 'commission-board'],
    ['/app/invoices', 'Invoices', 'invoices-table'],
    ['/app/expenses', 'Expenses', 'expenses-table'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading }).filter({ visible: true })).toBeVisible();
    if (testId) await expect(page.getByTestId(testId).filter({ visible: true })).toBeVisible();
  }
  await page.goto('/app/payments?show=overdue');
  await expect(page.getByTestId('demands-table').filter({ visible: true })).toContainText('interest');
});
