// M9 leases and deposits against the seeded database as app_user (RLS on): create a lease with parties and rent
// schedule, compliance rules, another agent blocked, deposit ledger permissions and balances, refund proof rule,
// statement shared with tenant and landlord on mock WhatsApp, renewal reminders at 90/60/30 days with a fake clock,
// expiry, and the renewal draft closing out the old lease. Fake numbers +91 90000 9XXXX; removed afterwards.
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

function iso(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
function shift(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
/** Noon IST on a date, as the fake clock. */
function clock(date: string): Date {
  return new Date(`${date}T06:30:00.000Z`);
}

run('leases and deposits in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const stamp = Number(String(Date.now()).slice(-3));
  const phone = (n: number) => `+91900009${String(5000 + ((stamp * 7 + n) % 4000)).padStart(4, '0')}`;
  let orgId = '';
  const users: Record<string, string> = {};
  const contactIds: string[] = [];
  const leaseIds = new Set<string>();
  let listing = { id: '', propertyId: '' };
  let landlordId = '';
  let tenantId = '';
  let leaseId = '';
  const today = iso(new Date());

  function sessionAs(key: string, role: RoleKey): Session {
    return {
      sessionId: 'test', userId: users[key]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${key}`,
      email: `${key}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  }

  async function contact(name: string, n: number): Promise<string> {
    const [c] = await owner`
      insert into contacts (organisation_id, first_name, last_name, full_name, primary_phone, phone_normalized, whatsapp_phone, primary_email, roles)
      values (${orgId}, ${name.split(' ')[0]!}, ${name.split(' ')[1]!}, ${name}, ${phone(n)}, ${phone(n).slice(3)}, ${phone(n)}, ${`lease.test${n}.${stamp}@example.com`}, '{}')
      returning id`;
    contactIds.push(c!.id as string);
    return c!.id as string;
  }

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    for (const k of ['asha', 'ravi', 'manager', 'accounts']) {
      const [u] = await owner`select id from users where organisation_id = ${orgId} and email = ${`${k}@example.com`}`;
      users[k] = u!.id as string;
    }
    await owner`update users set manager_id = ${users.manager!} where id = ${users.asha!} and manager_id is null`;
    const [l] = await owner`select id, property_id from listings where organisation_id = ${orgId} and deleted_at is null and listing_type = 'rent' and status = 'available' order by code limit 1`;
    listing = { id: l!.id as string, propertyId: l!.property_id as string };
    landlordId = await contact('Lena Testlandlord', 1);
    tenantId = await contact('Tariq Testtenant', 2);
  });

  afterAll(async () => {
    const ids = [...leaseIds];
    if (ids.length) {
      await owner.begin(async (t) => {
        await t`set local session_replication_role = replica`;
        await t`delete from deposit_ledger_entries where lease_id = any(${ids}::uuid[])`;
      });
      await owner`delete from tasks where lease_id = any(${ids}::uuid[])`;
      await owner`delete from notifications where entity_id = any(${ids}::uuid[])`;
      await owner`delete from activities where subject_type = 'lease' and subject_id = any(${ids}::uuid[])`;
      await owner.begin(async (t) => {
        await t`set local session_replication_role = replica`;
        await t`delete from audit_logs where entity_id = any(${ids}::uuid[]) or entity_type in ('deposit_ledger_entries', 'rent_schedules') and actor_id = any(${Object.values(users)}::uuid[]) and created_at > now() - interval '1 hour'`;
      });
      await owner`delete from rent_schedules where lease_id = any(${ids}::uuid[])`;
      await owner`delete from lease_parties where lease_id = any(${ids}::uuid[])`;
      await owner`update leases set renewed_from_lease_id = null where id = any(${ids}::uuid[])`;
      await owner`delete from leases where id = any(${ids}::uuid[])`;
    }
    await owner`delete from media where tags @> array['deposit_proof'] and created_by = ${users.accounts!} and created_at > now() - interval '1 hour'`;
    await owner`delete from messages where conversation_id in (select id from conversations where contact_id = any(${contactIds}::uuid[]))`;
    await owner`delete from conversations where contact_id = any(${contactIds}::uuid[])`;
    await owner`delete from activities where contact_id = any(${contactIds}::uuid[])`;
    await owner`update contacts set deleted_at = now(), primary_email = null where id = any(${contactIds}::uuid[])`;
    await owner.end();
  });

  it('creates an active lease with parties, an 11 month rent schedule and a timeline entry', async () => {
    current.session = sessionAs('asha', 'agent');
    const { createLease } = await import('@/modules/leases/actions');
    const bad = await createLease({ listingId: listing.id, licensorContactId: landlordId, licenseeContactIds: [landlordId], startDate: today, endDate: shift(today, 334), rentPaiseMonthly: 5_500_000, depositPaise: 16_500_000 });
    expect(bad.ok).toBe(false);
    const r = await createLease({
      listingId: listing.id, licensorContactId: landlordId, licenseeContactIds: [tenantId], startDate: today, endDate: shift(shift(today, 0), 333),
      rentPaiseMonthly: 5_500_000, depositPaise: 16_500_000, lockInMonths: 6, escalationPercent: 5, escalationEveryMonths: 12, activate: true,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    leaseId = r.data.id;
    leaseIds.add(leaseId);
    expect(r.data.code).toMatch(/^LS-\d+$/);
    const [l] = await owner`select status, agent_user_id, property_id from leases where id = ${leaseId}`;
    expect(l).toMatchObject({ status: 'active', agent_user_id: users.asha, property_id: listing.propertyId });
    const parties = await owner`select role, is_primary from lease_parties where lease_id = ${leaseId} order by role`;
    expect(parties.map((p) => String(p.role)).sort()).toEqual(['licensee', 'licensor']);
    const [{ n }] = (await owner`select count(*)::int as n from rent_schedules where lease_id = ${leaseId}`) as unknown as [{ n: number }];
    expect(n).toBeGreaterThanOrEqual(11);
    const [c] = await owner`select roles from contacts where id = ${tenantId}`;
    expect(c!.roles).toContain('tenant');
    const acts = await owner`select title from activities where subject_type = 'lease' and subject_id = ${leaseId}`;
    expect(acts.some((a) => String(a.title).startsWith('Lease LS-'))).toBe(true);
  });

  it('keeps compliance honest and blocks another agent from editing', async () => {
    const { updateCompliance } = await import('@/modules/leases/actions');
    current.session = sessionAs('ravi', 'agent');
    const blocked = await updateCompliance({ id: leaseId, registrationStatus: 'registered', registrationNumber: 'ADR-1', policeVerification: 'verified', policeVerificationRef: 'PV-1' });
    expect(blocked.ok).toBe(false);
    current.session = sessionAs('asha', 'agent');
    const noNumber = await updateCompliance({ id: leaseId, registrationStatus: 'registered', policeVerification: 'not_started' });
    expect(noNumber.ok).toBe(false);
    const ok = await updateCompliance({ id: leaseId, registrationStatus: 'registered', registrationNumber: 'ADR-TEST-1', policeVerification: 'submitted', policeVerificationRef: 'PV-TEST-1' });
    expect(ok.ok).toBe(true);
    const [l] = await owner`select registration_status, registered_at, police_verification from leases where id = ${leaseId}`;
    expect(l!.registration_status).toBe('registered');
    expect(l!.registered_at).not.toBeNull();
    expect(l!.police_verification).toBe('submitted');
  });

  it('posts deposit events as balanced pairs, only for finance roles, and refuses bad moves', async () => {
    const { recordDepositEvent } = await import('@/modules/deposits/actions');
    current.session = sessionAs('asha', 'agent');
    const agent = await recordDepositEvent({ leaseId, event: 'received', amountPaise: 16_500_000, occurredOn: today });
    expect(agent.ok).toBe(false);
    current.session = sessionAs('accounts', 'accounts');
    const half = await recordDepositEvent({ leaseId, event: 'received', amountPaise: 8_250_000, occurredOn: today, reference: 'UTR TEST1' });
    expect(half.ok).toBe(true);
    const over = await recordDepositEvent({ leaseId, event: 'received', amountPaise: 9_000_000, occurredOn: today });
    expect(over.ok).toBe(false);
    const rest = await recordDepositEvent({ leaseId, event: 'received', amountPaise: 8_250_000, occurredOn: today, reference: 'UTR TEST2' });
    expect(rest.ok).toBe(true);
    const tooMuch = await recordDepositEvent({ leaseId, event: 'transferred_to_landlord', amountPaise: 20_000_000, occurredOn: today });
    expect(tooMuch.ok).toBe(false);
    const xfer = await recordDepositEvent({ leaseId, event: 'transferred_to_landlord', amountPaise: 10_000_000, occurredOn: today, reference: 'UTR TEST3' });
    expect(xfer.ok).toBe(true);
    const noProof = await recordDepositEvent({ leaseId, event: 'refund', amountPaise: 6_500_000, holder: 'held_by_pranjal', occurredOn: today });
    expect(noProof.ok).toBe(false);
    if (noProof.ok) return;
    expect(noProof.error).toMatch(/UTR/);

    const rows = await owner`select entry_group_id, side, amount_paise from deposit_ledger_entries where lease_id = ${leaseId}`;
    expect(rows).toHaveLength(6);
    const byGroup = new Map<string, number>();
    for (const r of rows) byGroup.set(r.entry_group_id as string, (byGroup.get(r.entry_group_id as string) ?? 0) + (r.side === 'debit' ? 1 : -1) * Number(r.amount_paise));
    expect([...byGroup.values()].every((v) => v === 0)).toBe(true);

    const { fetchLease } = await import('@/modules/leases/actions');
    const l = await fetchLease(leaseId);
    expect(l!.deposit).toMatchObject({ receivedPaise: 16_500_000, heldByUsPaise: 6_500_000, heldByLandlordPaise: 10_000_000, pendingPaise: 0, refundablePaise: 16_500_000 });
    expect(l!.ledger).toHaveLength(3);
    expect(l!.ledger[0]!.receiptNo).toMatch(/^DR-[0-9A-F]{8}$/);
  });

  it('cannot edit or delete ledger rows, even as the owner role', async () => {
    await expect(owner`update deposit_ledger_entries set amount_paise = 1 where lease_id = ${leaseId}`).rejects.toThrow(/append-only/);
  });

  it('shares the deposit statement with the tenant and the landlord on mock WhatsApp', async () => {
    current.session = sessionAs('accounts', 'accounts');
    const { recordDepositEvent, shareDepositStatement } = await import('@/modules/deposits/actions');
    const refund = await recordDepositEvent({ leaseId, event: 'refund', amountPaise: 6_500_000, holder: 'held_by_pranjal', occurredOn: today, reference: 'UTR REFUND9' });
    expect(refund.ok).toBe(true);
    const r = await shareDepositStatement({ leaseId, to: ['tenant', 'landlord'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.sent.map((s) => s.role).sort()).toEqual(['landlord', 'tenant']);
    const msgs = await owner`
      select m.body from messages m join conversations c on c.id = m.conversation_id
      where c.contact_id = any(${[tenantId, landlordId]}::uuid[]) and m.direction = 'outbound'`;
    expect(msgs).toHaveLength(2);
    expect(String(msgs[0]!.body)).toContain('UTR REFUND9');
    expect(String(msgs[0]!.body)).toContain('₹1,65,000');
    const acts = await owner`select title from activities where subject_type = 'lease' and subject_id = ${leaseId} and type = 'deposit_event' and title like 'Deposit statement sent%'`;
    expect(acts).toHaveLength(2);
  });

  it('moves renewal status at 90, 60 and 30 days with tasks and alerts, once per step, then expires the lease', async () => {
    const { leaseRenewalTick } = await import('@/modules/leases/jobs');
    const [l] = await owner`select end_date::text as end from leases where id = ${leaseId}`;
    const end = l!.end as string;
    const ids = [leaseId];

    const t0 = await leaseRenewalTick(clock(shift(end, -100)), { orgId, leaseIds: ids });
    expect(t0.moved).toBe(0);
    const t1 = await leaseRenewalTick(clock(shift(end, -89)), { orgId, leaseIds: ids });
    expect(t1).toMatchObject({ moved: 1, tasks: 1 });
    const again = await leaseRenewalTick(clock(shift(end, -89)), { orgId, leaseIds: ids });
    expect(again.moved).toBe(0);
    expect((await owner`select renewal_status from leases where id = ${leaseId}`)[0]!.renewal_status).toBe('due_90');
    await leaseRenewalTick(clock(shift(end, -59)), { orgId, leaseIds: ids });
    expect((await owner`select renewal_status from leases where id = ${leaseId}`)[0]!.renewal_status).toBe('due_60');
    await leaseRenewalTick(clock(shift(end, -29)), { orgId, leaseIds: ids });
    expect((await owner`select renewal_status from leases where id = ${leaseId}`)[0]!.renewal_status).toBe('due_30');

    const tasks = await owner`select source, assignee_id, priority from tasks where lease_id = ${leaseId} order by created_at`;
    expect(tasks.map((t) => t.source)).toEqual(['lease_renewal_90', 'lease_renewal_60', 'lease_renewal_30']);
    expect(tasks.every((t) => t.assignee_id === users.asha)).toBe(true);
    expect(tasks[2]!.priority).toBe('high');
    const notes = await owner`select user_id from notifications where entity_id = ${leaseId} and type = 'lease.renewal'`;
    expect(notes.filter((n) => n.user_id === users.asha)).toHaveLength(3);
    const [mgr] = await owner`select manager_id from users where id = ${users.asha!}`;
    expect(notes.some((n) => n.user_id === mgr!.manager_id)).toBe(true);

    const exp = await leaseRenewalTick(clock(shift(end, 1)), { orgId, leaseIds: ids });
    expect(exp.expired).toBe(1);
    expect((await owner`select status from leases where id = ${leaseId}`)[0]!.status).toBe('expired');
  });

  it('drafts a renewal at the stepped-up rent and closes the old lease when the renewal starts', async () => {
    current.session = sessionAs('asha', 'agent');
    const { createRenewal, setLeaseStatus } = await import('@/modules/leases/actions');
    const r = await createRenewal({ id: leaseId, months: 11, increasePercent: 10 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    leaseIds.add(r.data.id);
    const [n] = await owner`select status, rent_paise_monthly, renewed_from_lease_id, start_date::text as start from leases where id = ${r.data.id}`;
    expect(n).toMatchObject({ status: 'draft', renewed_from_lease_id: leaseId });
    expect(Number(n!.rent_paise_monthly)).toBe(6_050_000);
    const dupe = await createRenewal({ id: leaseId, months: 11 });
    expect(dupe.ok).toBe(false);
    const parties = await owner`select count(*)::int as n from lease_parties where lease_id = ${r.data.id}`;
    expect(parties[0]!.n).toBe(2);
    const act = await setLeaseStatus({ id: r.data.id, status: 'active' });
    expect(act.ok).toBe(true);
    const [old] = await owner`select status, renewal_status from leases where id = ${leaseId}`;
    expect(old).toMatchObject({ status: 'renewed', renewal_status: 'renewed' });
  });
});
