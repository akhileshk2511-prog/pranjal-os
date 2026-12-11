// M2 lane Y: building / owner / mandate schemas, and authorisation of the buildings + owners server actions against the seeded DB.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';
import { buildingInput } from '@/modules/buildings/schema';
import { linkPropertyInput, mandateInput, ownerInput } from '@/modules/owners/schema';

const current: { session: Session | null } = { session: null };

vi.mock('@/lib/auth', () => ({
  requireSession: async () => {
    if (!current.session) throw new Error('no session');
    return current.session;
  },
  getSession: async () => current.session,
  requestMeta: async () => ({ ip: '127.0.0.1', userAgent: 'vitest' }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {} }));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: () => {}, get: () => undefined }) }));

const U1 = '01936f0e-0000-7000-8000-000000000001';
const U2 = '01936f0e-0000-7000-8000-000000000002';

describe('building schema', () => {
  it('accepts a minimal building and normalises blanks', () => {
    const r = buildingInput.parse({ name: 'Demo Heights', microMarketId: U1, pincode: '', address: '' });
    expect(r.pincode).toBeNull();
    expect(r.address).toBeNull();
    expect(r.ocStatus).toBe('unknown');
    expect(r.wings).toEqual([]);
  });
  it('rejects bad pincode, year and coordinates', () => {
    expect(buildingInput.safeParse({ name: 'X Tower', microMarketId: U1, pincode: '4000' }).success).toBe(false);
    expect(buildingInput.safeParse({ name: 'X Tower', microMarketId: U1, yearBuilt: 1850 }).success).toBe(false);
    expect(buildingInput.safeParse({ name: 'X Tower', microMarketId: U1, lat: 120 }).success).toBe(false);
    expect(buildingInput.safeParse({ name: 'X', microMarketId: U1 }).success).toBe(false);
  });
});

describe('owner schema', () => {
  it('normalises the phone to E.164 and lowercases email', () => {
    const r = ownerInput.parse({ fullName: 'Demo Owner', primaryPhone: '90000 01234', primaryEmail: 'Demo@Example.com', roles: ['owner'] });
    expect(r.primaryPhone).toBe('+919000001234');
    expect(r.primaryEmail).toBe('demo@example.com');
    expect(r.isNri).toBe(false);
  });
  it('needs a valid phone and at least one role', () => {
    expect(ownerInput.safeParse({ fullName: 'Demo Owner', primaryPhone: '12345', roles: ['owner'] }).success).toBe(false);
    expect(ownerInput.safeParse({ fullName: 'Demo Owner', primaryPhone: '9000001234', roles: [] }).success).toBe(false);
    expect(ownerInput.safeParse({ fullName: 'Demo Owner', primaryPhone: '9000001234', roles: ['tenant'] }).success).toBe(false);
  });
});

describe('mandate schema', () => {
  const base = { propertyId: U1, ownerContactId: U2, kind: 'exclusive', startDate: '2026-12-01', endDate: '2027-03-01', commissionMonths: 1 } as const;
  it('accepts a valid mandate and defaults to active', () => {
    expect(mandateInput.parse(base).status).toBe('active');
  });
  it('rejects end before start', () => {
    const r = mandateInput.safeParse({ ...base, endDate: '2026-11-01' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['endDate']);
  });
  it('requires some commission term', () => {
    const r = mandateInput.safeParse({ ...base, commissionMonths: null });
    expect(r.success).toBe(false);
    expect(mandateInput.safeParse({ ...base, commissionMonths: null, commissionTerms: 'Flat ₹50,000 on closure' }).success).toBe(true);
    expect(mandateInput.safeParse({ ...base, commissionMonths: null, commissionPercent: 2 }).success).toBe(true);
    expect(mandateInput.safeParse({ ...base, commissionPercent: 25 }).success).toBe(false);
  });
  it('link property needs exactly one of existing or new', () => {
    expect(linkPropertyInput.safeParse({ ownerContactId: U1 }).success).toBe(false);
    expect(linkPropertyInput.safeParse({ ownerContactId: U1, propertyId: U2 }).success).toBe(true);
    const property = { microMarketId: U1, propertyType: 'apartment', bhk: 2 } as const;
    expect(linkPropertyInput.safeParse({ ownerContactId: U1, property }).success).toBe(true);
    expect(linkPropertyInput.safeParse({ ownerContactId: U1, propertyId: U2, property }).success).toBe(false);
  });
});

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('buildings and owners actions: authorisation', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const tag = `vitest-y-${Date.now()}`;
  const phone = `+91900007${String(Date.now()).slice(-4)}`;
  let orgId = '';
  let marketId = '';
  const userIds: Partial<Record<RoleKey, string>> = {};
  const created = { contacts: [] as string[], properties: [] as string[] };

  function sessionAs(role: RoleKey): Session {
    return {
      sessionId: 'test', userId: userIds[role]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${role}`,
      email: `${role}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    };
  }

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where name = 'Pranjal Properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const rows = await owner`select u.id, r.key from users u join roles r on r.id = u.role_id where u.organisation_id = ${orgId} and u.deleted_at is null`;
    for (const r of rows) userIds[r.key as RoleKey] ??= r.id as string;
    const [m] = await owner`select id from micro_markets where organisation_id = ${orgId} and parent_id is not null and deleted_at is null limit 1`;
    marketId = m!.id as string;
  });

  afterAll(async () => {
    if (created.contacts.length) {
      await owner`delete from mandates where owner_contact_id in ${owner(created.contacts)}`;
      await owner`delete from property_owners where contact_id in ${owner(created.contacts)}`;
    }
    if (created.properties.length) await owner`delete from properties where id in ${owner(created.properties)}`;
    if (created.contacts.length) await owner`delete from contacts where id in ${owner(created.contacts)}`;
    await owner`delete from buildings where name like ${tag + '%'}`;
    await owner.end();
  });

  it('caller cannot create a building or an owner, and nothing is written', async () => {
    const { createBuilding } = await import('@/modules/buildings/actions');
    const { createOwner } = await import('@/modules/owners/actions');
    current.session = sessionAs('caller');
    expect((await createBuilding({ name: `${tag} Caller Tower`, microMarketId: marketId })).ok).toBe(false);
    expect((await createOwner({ fullName: 'Blocked Owner', primaryPhone: phone, roles: ['owner'] })).ok).toBe(false);
    const [b] = await owner`select count(*)::int as n from buildings where name like ${tag + '%'}`;
    expect(b!.n).toBe(0);
  });

  it('agent can edit a building they created but not one created by the director', async () => {
    const { createBuilding, updateBuilding } = await import('@/modules/buildings/actions');
    current.session = sessionAs('director');
    const d = await createBuilding({ name: `${tag} Director Tower`, microMarketId: marketId });
    expect(d.ok).toBe(true);
    current.session = sessionAs('agent');
    const a = await createBuilding({ name: `${tag} Agent Tower`, microMarketId: marketId });
    expect(a.ok).toBe(true);
    if (!d.ok || !a.ok) return;
    expect((await updateBuilding({ id: a.data.id, name: `${tag} Agent Tower Renamed`, microMarketId: marketId })).ok).toBe(true);
    expect((await updateBuilding({ id: d.data.id, name: `${tag} Hijacked`, microMarketId: marketId })).ok).toBe(false);
    const audits = await owner`select action from audit_logs where entity_id = ${a.data.id} order by created_at`;
    expect(audits.map((x) => x.action)).toEqual(['create', 'update']);
  });

  it('a building with live listings cannot be deleted', async () => {
    const { deleteBuilding } = await import('@/modules/buildings/actions');
    const [b] = await owner`select b.id from buildings b join properties p on p.building_id = b.id join listings l on l.property_id = p.id
      where b.organisation_id = ${orgId} and l.status = 'available' and l.deleted_at is null limit 1`;
    current.session = sessionAs('director');
    const res = await deleteBuilding({ id: b!.id as string });
    expect(res.ok).toBe(false);
    const [still] = await owner`select deleted_at from buildings where id = ${b!.id as string}`;
    expect(still!.deleted_at).toBeNull();
  });

  it('agent adds an owner, dedupes on phone, links a property, adds a mandate; another agent cannot see it', async () => {
    const { createOwner, createMandate, linkProperty, archiveOwner } = await import('@/modules/owners/actions');
    const { listOwners } = await import('@/modules/owners/queries');
    current.session = sessionAs('agent');
    const o = await createOwner({ fullName: `${tag} Owner`, primaryPhone: phone, roles: ['landlord'] });
    expect(o.ok).toBe(true);
    if (!o.ok) return;
    created.contacts.push(o.data.id);
    const again = await createOwner({ fullName: 'Same Number', primaryPhone: phone, roles: ['owner'] });
    expect(again.ok && again.data.existing && again.data.id === o.data.id).toBe(true);
    const [roles] = await owner`select roles from contacts where id = ${o.data.id}`;
    expect([...(roles!.roles as string[])].sort()).toEqual(['landlord', 'owner']);

    const start = '2026-12-01';
    const mandate = { ownerContactId: o.data.id, kind: 'exclusive' as const, startDate: start, endDate: '2027-02-28', commissionMonths: 1 };
    // Unlinked property: refused.
    const [someProp] = await owner`select id from properties where organisation_id = ${orgId} and deleted_at is null limit 1`;
    expect((await createMandate({ ...mandate, propertyId: someProp!.id as string })).ok).toBe(false);

    const link = await linkProperty({ ownerContactId: o.data.id, property: { microMarketId: marketId, propertyType: 'apartment', bhk: 2, carpetSqft: 650 } });
    expect(link.ok).toBe(true);
    if (!link.ok) return;
    created.properties.push(link.data.propertyId);
    const m = await createMandate({ ...mandate, propertyId: link.data.propertyId });
    expect(m.ok).toBe(true);

    const mine = await listOwners(sessionAs('agent'));
    const row = mine.find((r) => r.id === o.data.id);
    expect(row?.activeMandates).toBe(1);
    expect(row?.propertiesCount).toBe(1);

    // Archive is blocked while a mandate is active.
    current.session = sessionAs('director');
    expect((await archiveOwner({ id: o.data.id })).ok).toBe(false);

    // A different agent (own scope) does not see it.
    const [other] = await owner`select u.id from users u join roles r on r.id = u.role_id where u.organisation_id = ${orgId} and r.key = 'agent' and u.id <> ${userIds.agent!} and u.deleted_at is null limit 1`;
    if (other) {
      const theirs = await listOwners({ ...sessionAs('agent'), userId: other.id as string });
      expect(theirs.some((r) => r.id === o.data.id)).toBe(false);
    }
  });
});
