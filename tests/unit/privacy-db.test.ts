// M16-D against the seeded database as app_user (RLS on): log an erasure, the logger cannot approve it, a director
// manager can; the contact loses its identifiers, consents are withdrawn by new rows, and the export holds the person's data.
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

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('privacy requests in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  const users: Record<string, string> = {};
  let contactId = '';
  const phone = '+919000077123';

  const as = (key: string, role: RoleKey) => {
    current.session = {
      sessionId: 't', userId: users[key]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: key, email: `${key}@example.com`,
      avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  };
  const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    for (const [k, role] of [['meghna', 'director'], ['manager', 'sales_manager']] as const) {
      const [u] = await owner`select u.id from users u join roles r on r.id = u.role_id where u.organisation_id = ${orgId} and r.key = ${role} and u.deleted_at is null order by u.email limit 1`;
      users[k] = u!.id as string;
    }
    const [c] = await owner`
      insert into contacts (organisation_id, full_name, primary_phone, phone_normalized, primary_email, city, notes)
      values (${orgId}, 'Privacy Test Person', ${phone}, ${phone.slice(-10)}, 'privacy.test@example.com', 'Mumbai', 'likes sea view')
      returning id`;
    contactId = c!.id as string;
    await owner`insert into contact_consents (organisation_id, contact_id, purpose, status, source) values (${orgId}, ${contactId}, 'marketing', 'granted', 'test'), (${orgId}, ${contactId}, 'whatsapp', 'granted', 'test')`;
  });

  afterAll(async () => {
    await owner`delete from approval_requests where entity_type = 'dpdp_requests' and entity_id in (select id from dpdp_requests where contact_id = ${contactId})`;
    await owner`delete from dpdp_requests where contact_id = ${contactId}`;
    await owner.end();
  });

  it('exports, then erases only after a second person approves', async () => {
    const A = await import('@/modules/privacy/actions');
    const { buildExport } = await import('@/modules/privacy/service');
    const { withOrg } = await import('@/db/client');

    as('meghna', 'director');
    const exp = ok(await A.createPrivacyRequest({ contactId, kind: 'export' }));
    const data = await withOrg({ orgId, userId: users.meghna! }, (tx) => buildExport(tx, contactId));
    expect((data.contact as { primary_phone: string }).primary_phone).toBe(phone);
    expect((data.consents as unknown[]).length).toBe(2);
    ok(await A.completePrivacyRequest({ id: exp.id }));

    const er = ok(await A.createPrivacyRequest({ contactId, kind: 'erasure', notes: 'Asked by email from the address on file' }));
    const self = await A.approveErasure({ id: er.id });
    expect(self.ok).toBe(false);

    // Someone else with contacts.approve (a sales manager) can approve it.
    as('manager', 'sales_manager');
    const done = ok(await A.approveErasure({ id: er.id }));
    expect(done.changed.contacts).toBe(1);
    expect(done.changed.consents).toBe(2);

    const [c] = await owner`select full_name, primary_phone, primary_email, notes, deleted_at, do_not_contact from contacts where id = ${contactId}`;
    expect(c).toMatchObject({ full_name: 'Erased contact', primary_phone: null, primary_email: null, notes: null, do_not_contact: true });
    expect(c!.deleted_at).not.toBeNull();
    const [req] = await owner`select status from dpdp_requests where id = ${er.id}`;
    expect(req!.status).toBe('completed');
    const [audit] = await owner`select count(*)::int as n from audit_logs where entity_id = ${er.id} and action = 'approve'`;
    expect(audit!.n).toBe(1);
  });
});
