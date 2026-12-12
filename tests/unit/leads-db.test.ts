// M4 C1 against the seeded database as app_user (RLS on): list scoping and masking, keyset pages and timing,
// duplicates, manual add with re-engage, bulk reassign with undo, and contact merge. Uses fake +91 90000 6XXXX
// numbers; leads and their rows are removed afterwards, contacts are soft-deleted (consents are immutable).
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
  requestMeta: async () => ({ ip: '127.0.0.1', userAgent: 'vitest' }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {} }));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => {}) }));
vi.mock('@/lib/realtime/server', () => ({
  publish: vi.fn(async () => {}),
  toastUser: vi.fn(async () => {}),
  topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}`, board: (o: string, p: string) => `org:${o}:board:${p}` },
}));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('leads list, dedupe, bulk and merge in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const stamp = String(Date.now()).slice(-4);
  const phone = (n: number) => `+91 90000 6${String((Number(stamp) + n) % 10000).padStart(4, '0')}`;
  let orgId = '';
  const userIds: Partial<Record<RoleKey, string>> = {};
  const leadIds = new Set<string>();
  const contactIds = new Set<string>();

  function sessionAs(role: RoleKey): Session {
    return {
      sessionId: 'test', userId: userIds[role]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${role}`,
      email: `${role}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  }

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const rows = await owner`select u.id, r.key from users u join roles r on r.id = u.role_id where u.organisation_id = ${orgId} and u.deleted_at is null and u.is_active order by u.email`;
    for (const r of rows) userIds[r.key as RoleKey] ??= r.id as string;
  });

  afterAll(async () => {
    const leads = [...leadIds];
    const contacts = [...contactIds];
    if (leads.length) {
      for (const t of ['activities', 'utm_touches', 'lead_enquiries', 'assignment_log', 'stage_history', 'lead_scores', 'tasks']) {
        await owner.unsafe(`delete from ${t} where lead_id = any($1::uuid[])`, [leads]);
      }
      await owner`delete from taggings where entity_id = any(${leads}::uuid[])`;
      await owner`delete from leads where id = any(${leads}::uuid[])`;
    }
    if (contacts.length) {
      await owner`delete from activities where contact_id = any(${contacts}::uuid[])`;
      await owner`update contacts set deleted_at = now(), primary_email = null where id = any(${contacts}::uuid[])`;
    }
    await owner.end();
  });

  it('scopes the list by role, masks phones for callers, and stays under 50 ms', async () => {
    const { listLeadsPage } = await import('@/modules/leads/queries');
    const [{ n: total }] = (await owner`select count(*)::int as n from leads where organisation_id = ${orgId} and deleted_at is null`) as unknown as [{ n: number }];

    const director = await listLeadsPage(sessionAs('director'), { limit: 5000 });
    // Other database test files run in parallel and may add a lead between the count and the list, so the list
    // must fall between the counts taken before and after it.
    const [{ n: totalAfter }] = (await owner`select count(*)::int as n from leads where organisation_id = ${orgId} and deleted_at is null`) as unknown as [{ n: number }];
    expect(director.rows.length).toBeGreaterThanOrEqual(Math.min(total, 5000) - Math.max(0, total - totalAfter));
    expect(director.rows.length).toBeLessThanOrEqual(Math.min(Math.max(total, totalAfter), 5000));
    expect(director.rows.some((r) => r.phone?.startsWith('+91') && !r.phone.includes('X'))).toBe(true);

    const agent = sessionAs('agent');
    const mine = await listLeadsPage(agent, { limit: 5000 });
    expect(mine.rows.length).toBeGreaterThan(0);
    expect(mine.rows.length).toBeLessThan(director.rows.length);
    const [{ n: ownOrPresales }] = (await owner`
      select count(*)::int as n from leads l where l.organisation_id = ${orgId} and l.deleted_at is null and (l.owner_user_id = ${agent.userId} or l.presales_user_id = ${agent.userId}
        or exists (select 1 from lead_collaborators lc where lc.lead_id = l.id and lc.user_id = ${agent.userId} and lc.deleted_at is null))`) as unknown as [{ n: number }];
    // Same allowance as above: a parallel test may assign this agent a lead in between.
    expect(Math.abs(mine.rows.length - ownOrPresales)).toBeLessThanOrEqual(2);

    const caller = await listLeadsPage(sessionAs('caller'), { limit: 5000 });
    expect(caller.rows.length).toBeGreaterThan(0);
    for (const r of caller.rows) expect(r.phone === null || r.phone.includes('XXX')).toBe(true);
    expect(caller.rows.every((r) => r.phoneMasked)).toBe(true);

    // Timing: warm, then best of 5 for a 1,000 row page as the director (widest scope).
    const times: number[] = [];
    for (let i = 0; i < 6; i++) times.push((await listLeadsPage(sessionAs('director'), { limit: 1000 })).ms);
    const best = Math.min(...times.slice(1));
    console.log(`[leads] list page of 1000: best ${best} ms, all ${times.join(', ')} ms`);
    expect(best).toBeLessThan(50);
  });

  it('pages with a keyset cursor without overlap', async () => {
    const { listLeadsPage } = await import('@/modules/leads/queries');
    const s = sessionAs('director');
    const p1 = await listLeadsPage(s, { limit: 100 });
    expect(p1.next).not.toBeNull();
    const p2 = await listLeadsPage(s, { cursor: p1.next, limit: 100 });
    const ids1 = new Set(p1.rows.map((r) => r.id));
    expect(p2.rows.some((r) => ids1.has(r.id))).toBe(false);
    expect(Date.parse(p2.rows[0]!.createdAt)).toBeLessThanOrEqual(Date.parse(p1.rows.at(-1)!.createdAt));
  });

  it('counts orphans: open leads with no owner or an inactive owner', async () => {
    const { leadsPageData } = await import('@/modules/leads/queries');
    const { orphans, page } = await leadsPageData(sessionAs('director'), 5000);
    const [{ n }] = (await owner`
      select count(*)::int as n from leads l left join users u on u.id = l.owner_user_id
      where l.organisation_id = ${orgId} and l.deleted_at is null and l.status in ('new','open') and (l.owner_user_id is null or not u.is_active or u.deleted_at is not null)`) as unknown as [{ n: number }];
    expect(orphans).toBe(n);
    expect(orphans).toBeGreaterThan(0);
    expect(page.rows.filter((r) => (!r.ownerUserId || !r.ownerActive) && (r.status === 'new' || r.status === 'open')).length).toBe(n);
  });

  it('adds a lead manually, finds it as a duplicate, and re-engages instead of duplicating', async () => {
    const { createLead, checkDuplicates } = await import('@/modules/leads/actions');
    current.session = sessionAs('director');
    const p = phone(1);
    const r = await createLead({
      name: `Dedupe Demo ${stamp}`, phone: p, email: `dedupe.${stamp}@example.com`, source: 'walk_in', subSource: 'Weekend expo', consent: true,
      requirement: { intent: 'rent', bhkMin: 2, bhkMax: 2, rentMaxPaise: 80_000_00, depositMaxPaise: 4_00_000_00, furnishing: ['semi_furnished'], possession: 'immediate' },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    leadIds.add(r.data.leadId);
    contactIds.add(r.data.contactId);
    expect(r.data.isNew).toBe(true);
    const [lead] = await owner`select intent, rent_max_paise, sub_source, bhk_max from leads where id = ${r.data.leadId}`;
    expect(lead).toMatchObject({ intent: 'rent', sub_source: 'Weekend expo' });
    expect(Number(lead!.rent_max_paise)).toBe(80_000_00);
    const [consent] = await owner`select source from contact_consents where contact_id = ${r.data.contactId} order by captured_at desc limit 1`;
    expect(consent!.source).toBe('crm_manual:walk_in');

    const hits = await checkDuplicates({ phone: p.replace('+91 ', '') });
    expect(hits[0]?.contactId).toBe(r.data.contactId);
    expect(hits[0]?.matchedOn).toContain('phone');
    expect(hits[0]?.lead?.id).toBe(r.data.leadId);
    const byEmail = await checkDuplicates({ email: `DEDUPE.${stamp}@example.com` });
    expect(byEmail[0]?.contactId).toBe(r.data.contactId);
    const partial = await checkDuplicates({ phone: p.replace(/\D/g, '').slice(2, 9) });
    expect(partial.some((h) => h.contactId === r.data.contactId)).toBe(true);

    // Caller sees the duplicate with a masked phone.
    current.session = sessionAs('caller');
    const masked = await checkDuplicates({ phone: p });
    expect(masked[0]?.phone).toContain('XXX');

    current.session = sessionAs('director');
    const again = await createLead({ name: `Dedupe Demo ${stamp}`, phone: p, source: 'whatsapp', consent: true, requirement: { intent: 'rent' } });
    expect(again.ok && again.data.leadId).toBe(r.data.leadId);
    expect(again.ok && again.data.reEngaged).toBe(true);
    const [{ re }] = (await owner`select re_engaged_count as re from leads where id = ${r.data.leadId}`) as unknown as [{ re: number }];
    expect(re).toBeGreaterThanOrEqual(1);
  });

  it('bulk reassigns with undo, and agents cannot reassign', async () => {
    const { bulkReassign, undoReassign } = await import('@/modules/leads/actions');
    const a = [...leadIds][0] ?? null;
    expect(a).not.toBeNull();
    const target = userIds.agent!;
    const [before] = await owner`select owner_user_id from leads where id = ${a}`;

    current.session = sessionAs('agent');
    expect((await bulkReassign({ leadIds: [a!], ownerUserId: target })).ok).toBe(false);

    current.session = sessionAs('director');
    const other = (await owner`select id from users where organisation_id = ${orgId} and is_active and id <> ${before!.owner_user_id ?? '00000000-0000-0000-0000-000000000000'} and deleted_at is null limit 1`)[0]!.id as string;
    const r = await bulkReassign({ leadIds: [a!], ownerUserId: other });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.changed).toBe(1);
    expect((await owner`select owner_user_id from leads where id = ${a}`)[0]!.owner_user_id).toBe(other);
    const [log] = await owner`select reason, to_user_id from assignment_log where lead_id = ${a} order by created_at desc limit 1`;
    expect(log).toMatchObject({ reason: 'bulk', to_user_id: other });
    const [audit] = await owner`select action from audit_logs where organisation_id = ${orgId} and entity_type = 'leads' order by created_at desc limit 1`;
    expect(audit!.action).toBe('assign');

    const u = await undoReassign({ changes: r.data.undo });
    expect(u.ok && u.data.changed).toBe(1);
    expect((await owner`select owner_user_id from leads where id = ${a}`)[0]!.owner_user_id).toBe(before!.owner_user_id);
  });

  it('merges two contacts: moves leads, activities and tasks, copies consents, logs the merge', async () => {
    const { createLead, mergeContactsAction } = await import('@/modules/leads/actions');
    current.session = sessionAs('director');
    const one = await createLead({ name: `Merge Keep ${stamp}`, phone: phone(2), source: 'walk_in', consent: true, requirement: { intent: 'buy' } });
    const two = await createLead({ name: `Merge Gone ${stamp}`, phone: phone(3), email: `merge.${stamp}@example.com`, source: '99acres', consent: true, requirement: { intent: 'buy' } });
    expect(one.ok && two.ok).toBe(true);
    if (!one.ok || !two.ok) return;
    for (const x of [one.data, two.data]) {
      leadIds.add(x.leadId);
      contactIds.add(x.contactId);
    }
    await owner`insert into tasks (organisation_id, type, title, assignee_id, contact_id, lead_id) values (${orgId}, 'callback', 'Merge test call', ${userIds.director!}, ${two.data.contactId}, ${two.data.leadId})`;
    const [{ n: consentsBefore }] = (await owner`select count(*)::int as n from contact_consents where contact_id = ${one.data.contactId}`) as unknown as [{ n: number }];

    const r = await mergeContactsAction({ survivorId: one.data.contactId, mergedId: two.data.contactId, winners: { primaryEmail: 'merged' } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.moved['leads.contact_id']).toBe(1);
    expect(r.data.moved['tasks.contact_id']).toBe(1);
    expect(r.data.moved['activities.contact_id']).toBeGreaterThan(0);
    expect(r.data.consentsCopied).toBeGreaterThan(0);

    const [lead] = await owner`select contact_id from leads where id = ${two.data.leadId}`;
    expect(lead!.contact_id).toBe(one.data.contactId);
    const [survivor] = await owner`select primary_email, alt_phones, deleted_at from contacts where id = ${one.data.contactId}`;
    expect(survivor!.primary_email).toBe(`merge.${stamp}@example.com`);
    expect(survivor!.alt_phones).toContain(`+91${phone(3).replace(/\D/g, '').slice(-10)}`);
    expect(survivor!.deleted_at).toBeNull();
    const [gone] = await owner`select deleted_at from contacts where id = ${two.data.contactId}`;
    expect(gone!.deleted_at).not.toBeNull();
    const [{ n: consentsAfter }] = (await owner`select count(*)::int as n from contact_consents where contact_id = ${one.data.contactId}`) as unknown as [{ n: number }];
    expect(consentsAfter).toBe(consentsBefore + r.data.consentsCopied);
    const [log] = await owner`select merged_contact_id, snapshot from contact_merges where primary_contact_id = ${one.data.contactId}`;
    expect(log!.merged_contact_id).toBe(two.data.contactId);
    const [audit] = await owner`select action from audit_logs where entity_id = ${one.data.contactId} order by created_at desc limit 1`;
    expect(audit!.action).toBe('merge');
    await owner`delete from contact_merges where primary_contact_id = ${one.data.contactId}`.catch(() => {});
  });
});
