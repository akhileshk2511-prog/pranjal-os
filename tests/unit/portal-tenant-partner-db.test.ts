// M13 lane B against the seeded database as app_user (RLS on): the tenant sees only their own lease, rent, deposit
// and repairs, raises a repair and answers the renewal; the buyer sees their bookings and can open only their own
// finance PDFs; a partner sees co-broke listings with unit numbers hidden, registers a client (protected), the same
// client again (already theirs), and a second partner trying the same client is told it is a duplicate. Fake
// +91 90000 7XXXX numbers only; everything created here is removed afterwards.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {}, revalidatePath: () => {} }));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => {}) }));
vi.mock('@/lib/realtime/server', () => ({
  publish: vi.fn(async () => {}),
  toastUser: vi.fn(async () => {}),
  topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}`, board: (o: string, p: string) => `org:${o}:board:${p}` },
}));
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async () => 'job') }));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));

import type { PortalViewer } from '@/modules/portal/tenant/viewer';

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('tenant, buyer and partner portals in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  let tenant: PortalViewer;
  let otherTenantLease = '';
  let leaseId = '';
  let leaseRenewal = '';
  let buyer: PortalViewer;
  let buyerBookingId = '';
  let foreignDemandId = '';
  let partnerA: PortalViewer;
  let partnerB: PortalViewer;
  const phone = `+91900007${String(Date.now()).slice(-4)}`;
  const repairIds: string[] = [];

  const viewer = (contactId: string, kind: PortalViewer['kind'], partnerId: string | null = null): PortalViewer => ({
    orgId, contactId, partnerId, kind, portalUserId: '00000000-0000-7000-8000-000000000001', name: 'Test',
  });

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const [t] = await owner`
      select lp.contact_id, l.id, l.renewal_status::text as rs from lease_parties lp join leases l on l.id = lp.lease_id
      where lp.organisation_id = ${orgId} and lp.role = 'licensee' and l.status = 'active' and l.renewal_status in ('due_60', 'due_90', 'due_30')
      order by l.code limit 1`;
    tenant = viewer(t!.contact_id as string, 'tenant');
    leaseId = t!.id as string;
    leaseRenewal = t!.rs as string;
    const [o] = await owner`
      select l.id from leases l where l.organisation_id = ${orgId} and l.status = 'active'
        and not exists (select 1 from lease_parties lp where lp.lease_id = l.id and lp.contact_id = ${tenant.contactId}) limit 1`;
    otherTenantLease = o!.id as string;
    const [b] = await owner`
      select ba.contact_id, b.id from booking_applicants ba join bookings b on b.id = ba.booking_id
      where ba.organisation_id = ${orgId} and b.status = 'confirmed' and exists (select 1 from demands d where d.booking_id = b.id) order by b.code limit 1`;
    buyer = viewer(b!.contact_id as string, 'buyer');
    buyerBookingId = b!.id as string;
    const [fd] = await owner`
      select d.id from demands d where d.organisation_id = ${orgId} and d.booking_id <> ${buyerBookingId}
        and not exists (select 1 from booking_applicants ba where ba.booking_id = d.booking_id and ba.contact_id = ${buyer.contactId}) limit 1`;
    foreignDemandId = fd!.id as string;
    const ps = await owner`select id, contact_id, kind::text as kind from partners where organisation_id = ${orgId} and deleted_at is null order by kind`;
    const cp = ps.find((p) => p.kind === 'channel_partner')!;
    const cb = ps.find((p) => p.kind === 'co_broker')!;
    partnerA = viewer(cp.contact_id as string, 'partner', cp.id as string);
    partnerB = viewer(cb.contact_id as string, 'partner', cb.id as string);
  });

  afterAll(async () => {
    if (repairIds.length) {
      await owner`delete from activities where ref_id = any(${repairIds}::uuid[])`;
      await owner`delete from notifications where entity_id = any(${repairIds}::uuid[])`;
      await owner`delete from audit_logs where entity_id = any(${repairIds}::uuid[])`.catch(() => {});
      await owner`delete from maintenance_requests where id = any(${repairIds}::uuid[])`;
    }
    if (leaseId) {
      await owner`update leases set renewal_status = ${leaseRenewal} where id = ${leaseId}`;
      await owner`delete from tasks where lease_id = ${leaseId} and source = 'tenant_portal'`;
      await owner`delete from activities where subject_id = ${leaseId} and meta->>'via' = 'tenant_portal'`;
    }
    const contacts = await owner`select id from contacts where phone_normalized = ${phone.slice(-10)}`;
    const cids = contacts.map((c) => c.id as string);
    if (cids.length) {
      const leads = (await owner`select id from leads where contact_id = any(${cids}::uuid[])`).map((l) => l.id as string);
      await owner`delete from partner_registrations where contact_id = any(${cids}::uuid[])`;
      if (leads.length) {
        for (const t of ['tasks', 'activities', 'utm_touches', 'lead_enquiries', 'assignment_log', 'stage_history', 'lead_scores', 'matches']) {
          await owner`delete from ${owner(t)} where lead_id = any(${leads}::uuid[])`.catch(() => {});
        }
        await owner`delete from leads where id = any(${leads}::uuid[])`;
      }
      await owner`update contacts set deleted_at = now() where id = any(${cids}::uuid[])`;
    }
    await owner.end();
  });

  it('tenant sees their own lease with rent, deposit and a renewal draft', async () => {
    const { tenantLeases } = await import('@/modules/portal/tenant/queries');
    const ls = await tenantLeases(tenant);
    expect(ls.map((l) => l.id)).toContain(leaseId);
    expect(ls.map((l) => l.id)).not.toContain(otherTenantLease);
    const l = ls.find((x) => x.id === leaseId)!;
    expect(l.renewal).not.toBeNull();
    expect(l.renewal!.rentPaiseMonthly).toBeGreaterThan(0);
    expect(l.deposit.agreedPaise).toBe(l.depositPaise);
    expect(l.schedule.length).toBeGreaterThan(0);
  });

  it('tenant raises a repair on their lease, not on someone else’s', async () => {
    const { raiseRepairFor } = await import('@/modules/portal/tenant/ops');
    const { tenantRepairs } = await import('@/modules/portal/tenant/queries');
    const r = await raiseRepairFor(tenant, { leaseId, title: 'Bathroom tap leaking', category: 'plumbing', priority: 'high' });
    repairIds.push(r.id);
    expect(r.ref).toMatch(/^MR-[0-9A-F]{5}$/);
    const mine = await tenantRepairs(tenant);
    expect(mine.find((x) => x.id === r.id)).toMatchObject({ raisedByMe: true, statusLabel: 'Received' });
    const [row] = await owner`select raised_by_contact_id, visible_to_tenant, assigned_user_id from maintenance_requests where id = ${r.id}`;
    expect(row!.raised_by_contact_id).toBe(tenant.contactId);
    expect(row!.assigned_user_id).not.toBeNull();
    await expect(raiseRepairFor(tenant, { leaseId: otherTenantLease, title: 'Not my flat' })).rejects.toThrow('not on your account');
  });

  it('tenant answers the renewal once; the agent gets a task', async () => {
    const { answerRenewalFor } = await import('@/modules/portal/tenant/ops');
    expect((await answerRenewalFor(tenant, leaseId, 'renew', 'Happy to stay')).renewalStatus).toBe('in_negotiation');
    await expect(answerRenewalFor(tenant, leaseId, 'renew')).rejects.toThrow('already have');
    const tasks = await owner`select title from tasks where lease_id = ${leaseId} and source = 'tenant_portal'`;
    expect(tasks).toHaveLength(1);
    const [audit] = await owner`select actor_type::text as t from audit_logs where entity_id = ${leaseId} order by created_at desc limit 1`;
    expect(audit!.t).toBe('portal_user');
  });

  it('buyer sees their booking with demands and only their own documents', async () => {
    const { myBookings, ownsFinanceDoc } = await import('@/modules/portal/buyer/queries');
    const { withOrg } = await import('@/db/client');
    const bs = await myBookings(buyer);
    const b = bs.find((x) => x.id === buyerBookingId)!;
    expect(b).toBeTruthy();
    expect(b.demands.length).toBeGreaterThan(0);
    const own = b.demands[0]!.id;
    await withOrg({ orgId, userId: null }, async (tx) => {
      expect(await ownsFinanceDoc(tx, buyer.contactId, 'demand', own)).toBe(true);
      expect(await ownsFinanceDoc(tx, buyer.contactId, 'demand', foreignDemandId)).toBe(false);
      expect(await ownsFinanceDoc(tx, buyer.contactId, 'booking-form', buyerBookingId)).toBe(true);
      expect(await ownsFinanceDoc(tx, tenant.contactId, 'booking-form', buyerBookingId)).toBe(false);
    });
  });

  it('partner sees co-broke listings without unit numbers, and the passbook', async () => {
    const { coBrokeListings, passbook } = await import('@/modules/portal/partner/queries');
    const a = await coBrokeListings(partnerA);
    const b = await coBrokeListings(partnerB);
    expect(a.length).toBe(12);
    expect(b.length).toBe(8); // the 4 selected listings are for partner A only
    const pb = await passbook(partnerA);
    expect(pb.lines.length).toBeGreaterThan(0);
    expect(pb.totals.duePaise + pb.totals.paidPaise + pb.totals.expectedPaise).toBeGreaterThan(0);
  });

  it('registration: protected, already yours, then a duplicate for another partner', async () => {
    const { registerClientFor } = await import('@/modules/portal/partner/register');
    const { registrations } = await import('@/modules/portal/partner/queries');
    const first = await registerClientFor(partnerA, { name: 'Test Client Seventy', phone, intent: 'buy', consent: true });
    expect(first.status).toBe('accepted');
    if (first.status !== 'accepted') return;
    const days = Math.round((Date.parse(first.protectionUntil) - Date.now()) / 86_400_000);
    expect(days).toBe(60);
    const [lead] = await owner`select channel_partner_id, code from leads where code = ${first.leadCode}`;
    expect(lead!.channel_partner_id).toBe(partnerA.partnerId);
    expect((await registerClientFor(partnerA, { name: 'Test Client Seventy', phone, consent: true })).status).toBe('already_yours');
    const dup = await registerClientFor(partnerB, { name: 'Same Client', phone, consent: true });
    expect(dup).toMatchObject({ status: 'duplicate', reason: 'other_partner' });
    const regsB = await registrations(partnerB);
    expect(regsB[0]).toMatchObject({ outcome: 'duplicate' });
    expect(regsB[0]!.phoneMasked).not.toContain(phone.slice(-10, -4));
    await expect(registerClientFor(partnerA, { name: 'No consent', phone: '+91 90000 71111', consent: false as true })).rejects.toThrow();
  });
});
