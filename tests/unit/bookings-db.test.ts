// M10 lane D against the seeded database as app_user (RLS on): book a unit end to end. Cost sheet, KYC upload with
// masked numbers, approval chain (manager cannot sign a director step), mock e-sign, booking amount with receipt,
// confirm (unit booked, demands raised, commissions due), demand letter sent on WhatsApp and email through the mocks,
// firm brokerage invoiced and paid, a cheque that waits to clear, cash limit, and cancel. Everything is removed after.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

const current: { session: Session | null } = { session: null };
vi.mock('@/lib/auth', () => ({
  requireSession: async () => {
    if (!current.session) throw new Error('no session');
    return current.session;
  },
  getSession: async () => current.session,
  requestMeta: async () => ({ ip: '127.0.0.9', userAgent: 'vitest' }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {} }));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => {}) }));
vi.mock('@/lib/realtime/server', () => ({
  publish: vi.fn(async () => {}),
  toastUser: vi.fn(async () => {}),
  topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}`, board: (o: string, p: string) => `org:${o}:board:${p}` },
}));
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async () => 'job') }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('booking engine in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  const users: Record<string, string> = {};
  const bookingIds: string[] = [];
  const touchedUnits: { id: string; status: string }[] = [];
  let unitA = '';
  let unitB = '';
  let lead: { id: string; contactId: string } = { id: '', contactId: '' };
  let planId = '';

  function sessionAs(key: string, role: RoleKey): Session {
    return {
      sessionId: 'test', userId: users[key]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${key}`,
      email: `${key}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  }
  const as = (key: string, role: RoleKey) => {
    current.session = sessionAs(key, role);
  };
  const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    for (const k of ['accounts', 'manager', 'meghna']) {
      const [u] = await owner`select id from users where organisation_id = ${orgId} and email = ${`${k}@example.com`}`;
      users[k] = u!.id as string;
    }
    const units = await owner`
      select u.id, u.status, u.project_id from units u
      where u.organisation_id = ${orgId} and u.status = 'available' and u.deleted_at is null
        and exists (select 1 from pricing_schemes s where s.project_id = u.project_id and s.is_active)
        and not exists (select 1 from bookings b where b.unit_id = u.id and b.status <> 'cancelled')
        and u.project_id = (select s.project_id from pricing_schemes s where s.organisation_id = ${orgId} and s.is_active order by s.project_id limit 1)
      order by u.unit_number limit 2`;
    if (units.length < 2) throw new Error('No available priced units; run pnpm db:fresh');
    unitA = units[0]!.id as string;
    unitB = units[1]!.id as string;
    for (const u of units) touchedUnits.push({ id: u.id as string, status: u.status as string });
    const [p] = await owner`select id from payment_plans where project_id = ${units[0]!.project_id} and kind = 'construction_linked' limit 1`;
    planId = p!.id as string;
    const [l] = await owner`
      select l.id, l.contact_id from leads l join contacts c on c.id = l.contact_id
      where l.organisation_id = ${orgId} and l.deleted_at is null and c.primary_phone is not null and c.primary_email is not null and not c.do_not_contact
        and not exists (select 1 from suppression_list s where s.deleted_at is null and (s.value = c.primary_phone or s.value = c.primary_email or s.value = c.whatsapp_phone))
      order by l.code limit 1`;
    lead = { id: l!.id as string, contactId: l!.contact_id as string };
  });

  afterAll(async () => {
    if (bookingIds.length) {
      const pays = (await owner`select id from payments where booking_id = any(${bookingIds}::uuid[])`).map((r) => r.id as string);
      const invs = (await owner`select distinct invoice_id from commissions where booking_id = any(${bookingIds}::uuid[]) and invoice_id is not null`).map((r) => r.invoice_id as string);
      const media = [
        ...(await owner`select media_id as id from kyc_documents where booking_id = any(${bookingIds}::uuid[])`),
        ...(await owner`select pdf_media_id as id from demands where booking_id = any(${bookingIds}::uuid[]) and pdf_media_id is not null`),
      ].map((r) => r.id as string);
      await owner`delete from receipts where payment_id = any(${pays}::uuid[])`;
      await owner`delete from payments where id = any(${pays}::uuid[])`;
      await owner`delete from demands where booking_id = any(${bookingIds}::uuid[])`;
      const payouts = (await owner`select payout_id from commissions where booking_id = any(${bookingIds}::uuid[]) and payout_id is not null`).map((r) => r.payout_id as string);
      await owner`delete from commissions where booking_id = any(${bookingIds}::uuid[])`;
      await owner`delete from payouts where id = any(${payouts}::uuid[])`;
      await owner`delete from invoices where id = any(${invs}::uuid[])`;
      await owner`delete from kyc_documents where booking_id = any(${bookingIds}::uuid[])`;
      await owner`delete from approval_requests where entity_id = any(${bookingIds}::uuid[])`;
      await owner`delete from audit_logs where entity_id = any(${bookingIds}::uuid[])`.catch(() => {});
      const sheets = (await owner`select cost_sheet_id from bookings where id = any(${bookingIds}::uuid[])`).map((r) => r.cost_sheet_id as string);
      await owner`delete from bookings where id = any(${bookingIds}::uuid[])`;
      await owner`delete from cost_sheets where id = any(${sheets}::uuid[])`;
      await owner`delete from media where id = any(${media}::uuid[])`;
    }
    for (const u of touchedUnits) await owner`update units set status = ${u.status}, hold_by_user_id = null, hold_lead_id = null, hold_expires_at = null where id = ${u.id}`;
    await owner.end();
  });

  it('books a unit end to end: KYC, approval, e-sign, booking amount, confirm, demand, invoice', async () => {
    const A = await import('@/modules/bookings/actions');
    const P = await import('@/modules/payments/actions');
    const C = await import('@/modules/commissions/actions');

    as('accounts', 'accounts');
    const q = ok(await A.quoteUnit({ unitId: unitA, discountPaise: 0 }));
    expect(q!.sheet.totalPaise).toBeGreaterThan(q!.sheet.agreementValuePaise);

    // 1.5% discount: needs the manager and then a director.
    const discount = Math.round((q!.sheet.agreementValuePaise * 0.015) / 100) * 100;
    const created = ok(await A.createBooking({ unitId: unitA, leadId: lead.id, primaryContactId: lead.contactId, paymentPlanId: planId, discountPaise: discount, bookingAmountPaise: 5_00_000_00, buyer: 'man' }));
    bookingIds.push(created.id);
    expect(created.code).toMatch(/^BK-\d+$/);
    const [b0] = await owner`select status, agreement_value_paise from bookings where id = ${created.id}`;
    expect(b0!.status).toBe('kyc_pending');
    expect(Number(b0!.agreement_value_paise)).toBe(q!.sheet.agreementValuePaise - discount);
    expect((await owner`select status from commissions where booking_id = ${created.id}`).every((r) => r.status === 'projected')).toBe(true);

    // KYC: approval refused until PAN and address proof are in.
    expect((await A.submitForApproval({ id: created.id })).ok).toBe(false);
    const up = async (kind: string, number: string) => {
      const fd = new FormData();
      fd.set('bookingId', created.id);
      fd.set('contactId', lead.contactId);
      fd.set('kind', kind);
      fd.set('number', number);
      fd.set('file', new File([new Uint8Array([37, 80, 68, 70, 45])], `${kind}.pdf`, { type: 'application/pdf' }));
      return A.uploadKyc(fd);
    };
    expect((await up('pan', 'ABCD123')).ok).toBe(false);
    expect(ok(await up('pan', 'ABCDE1234F')).numberMasked).toBe('XXXXXX234F');
    expect(ok(await up('aadhaar', '2345 6789 0123')).numberMasked).toBe('XXXX XXXX 0123');
    const [raw] = await owner`select count(*)::int as n from kyc_documents where booking_id = ${created.id} and (number_masked like '%ABCDE%' or number_masked like '%2345%')`;
    expect(raw!.n).toBe(0);
    expect(ok(await A.submitForApproval({ id: created.id })).chain).toEqual(['sales_manager', 'director']);

    // Approval chain.
    as('manager', 'sales_manager');
    expect(ok(await A.decideApproval({ id: created.id, decision: 'approve', note: null })).status).toBe('pending_approval');
    expect((await A.decideApproval({ id: created.id, decision: 'approve', note: null })).ok).toBe(false); // director step
    as('meghna', 'director');
    expect(ok(await A.decideApproval({ id: created.id, decision: 'approve', note: 'ok' })).status).toBe('approved');
    const [b1] = await owner`select status, esign_status, esign_ref from bookings where id = ${created.id}`;
    expect(b1!.esign_status).toBe('sent');
    expect(String(b1!.esign_ref)).toMatch(/^mock_esign_/);

    // Confirm is blocked until signed and the booking amount clears.
    as('accounts', 'accounts');
    expect((await A.confirmBooking({ id: created.id })).ok).toBe(false);
    ok(await A.simulateSignature({ id: created.id, outcome: 'signed' }));
    const cash = await P.recordPayment({ bookingId: created.id, amountPaise: 2_50_000_00, mode: 'cash', receivedOn: '2026-12-10' });
    expect(cash.ok).toBe(false);
    const pay = ok(await P.recordPayment({ bookingId: created.id, amountPaise: 5_00_000_00, mode: 'neft', reference: 'NEFTTEST1', receivedOn: '2026-12-10' }));
    expect(pay.receiptCode).toMatch(/^RC-\d+$/);

    const conf = ok(await A.confirmBooking({ id: created.id }));
    expect(conf.raised).toBeGreaterThan(0);
    const [u] = await owner`select status from units where id = ${unitA}`;
    expect(u!.status).toBe('booked');
    const comm = await owner`select beneficiary, status, amount_paise from commissions where booking_id = ${created.id}`;
    expect(comm.length).toBeGreaterThan(0);
    expect(comm.every((r) => r.status === 'due')).toBe(true);
    // The booking amount went to the first demand.
    const [first] = await owner`select d.id, d.status from demands d join payment_plan_stages s on s.id = d.plan_stage_id where d.booking_id = ${created.id} order by s.sequence limit 1`;
    expect(['partially_paid', 'paid']).toContain(first!.status);

    // Demand letter on WhatsApp and email through the mocks, PDF stored privately.
    const sent = ok(await P.sendDemand({ id: first!.id as string, channels: ['whatsapp', 'email'] }));
    expect(sent.sent.sort()).toEqual(['email', 'whatsapp']);
    const [d1] = await owner`select pdf_media_id, sent_channels from demands where id = ${first!.id}`;
    expect(d1!.pdf_media_id).not.toBeNull();
    const msgs = await owner`select channel, provider from messages where contact_id = ${lead.contactId} and body like ${'%Demand DM-%'} order by created_at desc limit 2`;
    expect(msgs.map((m) => m.channel).sort()).toEqual(['email', 'whatsapp']);

    // A cheque waits to clear before it gets a receipt.
    const chq = ok(await P.recordPayment({ bookingId: created.id, demandId: first!.id as string, amountPaise: 1_000_00, mode: 'cheque', reference: '000123', receivedOn: '2026-12-11' }));
    expect(chq.receiptCode).toBeNull();
    expect(ok(await P.setPaymentStatus({ id: chq.id, status: 'cleared' })).receiptCode).toMatch(/^RC-/);

    // Firm brokerage invoiced and paid.
    const [firm] = await owner`select id, amount_paise from commissions where booking_id = ${created.id} and beneficiary = 'firm'`;
    const inv = ok(await C.createInvoice({ commissionIds: [firm!.id as string], billToName: 'Sample Developers Pvt Ltd (demo)', gstin: null }));
    expect(inv.code).toMatch(/^PP\/\d{2}-\d{2}\/\d{4}$/);
    const [i1] = await owner`select subtotal_paise, cgst_paise, sgst_paise, total_paise from invoices where id = ${inv.id}`;
    expect(Number(i1!.cgst_paise) + Number(i1!.sgst_paise)).toBe(Math.round((Number(firm!.amount_paise) * 0.18) / 100) * 100);
    ok(await C.setInvoiceStatus({ id: inv.id, status: 'paid' }));
    const [f2] = await owner`select status from commissions where id = ${firm!.id}`;
    expect(f2!.status).toBe('paid');
    expect((await C.moveCommission({ id: firm!.id as string, to: 'paid' })).ok).toBe(false);
    ok(await C.moveCommission({ id: firm!.id as string, to: 'settled' }));

    // Agent payout.
    const [agent] = await owner`select id from commissions where booking_id = ${created.id} and beneficiary = 'agent' limit 1`;
    if (agent) {
      ok(await C.moveCommission({ id: agent.id as string, to: 'paid' }));
      const [a2] = await owner`select status, payout_id from commissions where id = ${agent.id}`;
      expect(a2!.status).toBe('paid');
      expect(a2!.payout_id).not.toBeNull();
    }
  });

  it('a second booking on the same unit is refused; cancelling a draft keeps the unit available', async () => {
    const A = await import('@/modules/bookings/actions');
    as('accounts', 'accounts');
    const dup = await A.createBooking({ unitId: unitA, leadId: lead.id, primaryContactId: lead.contactId, paymentPlanId: planId, discountPaise: 0, bookingAmountPaise: 1_00_000_00, buyer: 'man' });
    expect(dup.ok).toBe(false);
    const b = ok(await A.createBooking({ unitId: unitB, leadId: lead.id, primaryContactId: lead.contactId, paymentPlanId: planId, discountPaise: 0, bookingAmountPaise: 1_00_000_00, buyer: 'woman' }));
    bookingIds.push(b.id);
    const again = await A.createBooking({ unitId: unitB, leadId: null, primaryContactId: lead.contactId, paymentPlanId: planId, discountPaise: 0, bookingAmountPaise: 1_00_000_00, buyer: 'man' });
    expect(again.ok).toBe(false);
    ok(await A.cancelBooking({ id: b.id, reason: 'Customer changed mind' }));
    const [r] = await owner`select b.status, u.status as unit from bookings b join units u on u.id = b.unit_id where b.id = ${b.id}`;
    expect(r!.status).toBe('cancelled');
    expect(r!.unit).toBe('available');
    // An agent cannot create bookings.
    const [asha] = await owner`select id from users where organisation_id = ${orgId} and email = 'asha@example.com'`;
    users.asha = asha!.id as string;
    as('asha', 'agent');
    expect((await A.createBooking({ unitId: unitB, leadId: null, primaryContactId: lead.contactId, paymentPlanId: planId, discountPaise: 0, bookingAmountPaise: 1_00_000_00, buyer: 'man' })).ok).toBe(false);
  });

  it('daily finance run marks overdue demands with interest', async () => {
    const { dailyFinanceTx } = await import('@/modules/bookings/service');
    const { withOrg } = await import('@/db/client');
    const [d] = await owner`select d.id from demands d join bookings b on b.id = d.booking_id where b.organisation_id = ${orgId} and d.status = 'overdue' limit 1`;
    if (!d) return;
    const r = await withOrg({ orgId, userId: null }, (tx) => dailyFinanceTx(tx, orgId));
    expect(r.overdue).toBeGreaterThan(0);
    const [d2] = await owner`select interest_paise from demands where id = ${d.id}`;
    expect(Number(d2!.interest_paise)).toBeGreaterThan(0);
  });
});
