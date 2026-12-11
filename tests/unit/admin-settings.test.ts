// Settings (F1.10): zod schemas, and authorisation + audit of the admin server actions against the seeded DB.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';
import { branchInput } from '@/modules/admin/branches-schema';
import { orgProfileInput } from '@/modules/admin/org-schema';
import { teamInput } from '@/modules/admin/teams-schema';
import { changePasswordInput, createUserInput, generateTempPassword, indianPhone } from '@/modules/admin/users-schema';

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

describe('admin schemas', () => {
  it('normalises Indian mobiles and rejects bad ones', () => {
    expect(indianPhone.parse('98200 12345')).toBe('+919820012345');
    expect(indianPhone.parse('+91 90000 01234')).toBe('+919000001234');
    expect(indianPhone.parse('')).toBeNull();
    expect(indianPhone.safeParse('12345').success).toBe(false);
    expect(indianPhone.safeParse('5820012345').success).toBe(false);
  });

  it('validates GSTIN only when present', () => {
    const base = { name: 'Pranjal Properties', timezone: 'Asia/Kolkata', workingHours: { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null } };
    expect(orgProfileInput.safeParse({ ...base, gstin: '' }).success).toBe(true);
    expect(orgProfileInput.safeParse({ ...base, gstin: '27abcde1234f1z5' }).success).toBe(true);
    expect(orgProfileInput.safeParse({ ...base, gstin: 'NOT-A-GSTIN' }).success).toBe(false);
    expect(orgProfileInput.safeParse({ ...base, workingHours: { ...base.workingHours, mon: { open: '19:00', close: '10:00' } } }).success).toBe(false);
  });

  it('requires the team lead to be a member', () => {
    const lead = '01936f0e-0000-7000-8000-000000000001';
    expect(teamInput.safeParse({ name: 'Sales', kind: 'sales', leadUserId: lead, memberIds: [] }).success).toBe(false);
    expect(teamInput.safeParse({ name: 'Sales', kind: 'sales', leadUserId: lead, memberIds: [lead] }).success).toBe(true);
  });

  it('checks branch codes, emails and passwords', () => {
    expect(branchInput.safeParse({ name: 'Andheri West', code: 'aw-01' }).data?.code).toBe('AW-01');
    expect(branchInput.safeParse({ name: 'Andheri West', code: 'A' }).success).toBe(false);
    expect(createUserInput.safeParse({ fullName: 'X Y', email: 'bad', roleId: '01936f0e-0000-7000-8000-000000000001' }).success).toBe(false);
    expect(changePasswordInput.safeParse({ current: 'a', next: 'abcdefghij1', confirm: 'abcdefghij2' }).success).toBe(false);
    expect(changePasswordInput.safeParse({ current: 'a', next: 'abcdefghijk', confirm: 'abcdefghijk' }).success).toBe(false);
    expect(changePasswordInput.safeParse({ current: 'a', next: 'abcdefghij1', confirm: 'abcdefghij1' }).success).toBe(true);
  });

  it('generates readable temporary passwords', () => {
    const p = generateTempPassword();
    expect(p).toMatch(/^[A-Za-z]{8}\d{3}$/);
    expect(p).not.toMatch(/[O0Il1]/);
  });
});

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('admin actions: authorisation and audit', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const tag = `vitest-${Date.now()}`;
  let orgId = '';
  const userIds: Partial<Record<RoleKey, string>> = {};

  function sessionAs(role: RoleKey): Session {
    return {
      sessionId: 'test',
      userId: userIds[role]!,
      orgId,
      orgName: 'Pranjal Properties',
      roleKey: role,
      roleName: role,
      fullName: `Test ${role}`,
      email: `${role}@example.com`,
      avatarUrl: null,
      branchId: null,
      teamIds: [],
      isSuperAdmin: false,
      locale: 'en',
      permissions: DEFAULT_PERMISSIONS[role],
    };
  }

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where name = 'Pranjal Properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const rows = await owner`select u.id, r.key from users u join roles r on r.id = u.role_id where u.organisation_id = ${orgId} and u.deleted_at is null`;
    for (const r of rows) userIds[r.key as RoleKey] ??= r.id as string;
  });

  afterAll(async () => {
    await owner`delete from team_members where team_id in (select id from teams where name like ${tag + '%'})`;
    await owner`delete from teams where name like ${tag + '%'}`;
    await owner`delete from user_credentials where user_id in (select id from users where email like ${tag + '%'})`;
    await owner`delete from users where email like ${tag + '%'}`;
    await owner.end();
  });

  it('caller cannot create a person or a team, and nothing is written', async () => {
    const { createUser } = await import('@/modules/admin/users-actions');
    const { saveTeam } = await import('@/modules/admin/teams-actions');
    current.session = sessionAs('caller');
    const roleId = (await owner`select id from roles where organisation_id = ${orgId} and key = 'agent'`)[0]!.id as string;
    const u = await createUser({ fullName: 'Blocked Person', email: `${tag}-blocked@example.com`, roleId });
    expect(u.ok).toBe(false);
    const t = await saveTeam({ name: `${tag} blocked`, kind: 'sales', memberIds: [] });
    expect(t.ok).toBe(false);
    const [c] = await owner`select count(*)::int as n from users where email = ${`${tag}-blocked@example.com`}`;
    expect(c!.n).toBe(0);
  });

  it('director creates a team and a person; both are audited', async () => {
    const { createUser } = await import('@/modules/admin/users-actions');
    const { saveTeam } = await import('@/modules/admin/teams-actions');
    current.session = sessionAs('director');
    const roleId = (await owner`select id from roles where organisation_id = ${orgId} and key = 'agent'`)[0]!.id as string;
    const team = await saveTeam({ name: `${tag} Leasing`, kind: 'leasing', memberIds: [userIds.agent!], leadUserId: userIds.agent! });
    expect(team.ok).toBe(true);
    const user = await createUser({ fullName: 'Vitest Newagent', email: `${tag}-new@example.com`, phone: '90000 09999', roleId, teamIds: team.ok ? [team.data.id] : [] });
    expect(user.ok).toBe(true);
    if (!user.ok || !team.ok) return;
    expect(user.data.tempPassword).toMatch(/^[A-Za-z]{8}\d{3}$/);
    const audits = await owner`select entity_type, action, actor_id from audit_logs where entity_id in (${team.data.id}, ${user.data.id}) order by created_at`;
    expect(audits.map((a) => `${a.entity_type}:${a.action}`)).toEqual(['teams:create', 'users:create']);
    expect(audits.every((a) => a.actor_id === userIds.director)).toBe(true);
    const [m] = await owner`select count(*)::int as n from team_members where team_id = ${team.data.id}`;
    expect(m!.n).toBe(2);
  });

  it('director cannot deactivate themselves; agent can set own availability', async () => {
    const { setUserActive } = await import('@/modules/admin/users-actions');
    const { setMyAvailability } = await import('@/modules/admin/profile-actions');
    current.session = sessionAs('director');
    const self = await setUserActive({ id: userIds.director!, isActive: false });
    expect(self.ok).toBe(false);
    current.session = sessionAs('agent');
    const av = await setMyAvailability({ availability: 'away' });
    expect(av.ok).toBe(true);
    const [u] = await owner`select availability from users where id = ${userIds.agent!}`;
    expect(u!.availability).toBe('away');
    await owner`update users set availability = 'available' where id = ${userIds.agent!}`;
  });
});
