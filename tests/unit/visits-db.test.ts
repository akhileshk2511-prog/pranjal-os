// M8 visits against the seeded database as app_user (RLS on): book from a lead (slots, listings, reminders, stage
// move to "Site visit scheduled"), clash guard, client reschedule by token, check-in with distance (idempotent
// replay), feedback (stage "Site visit done", follow-up task), worker reminders and the missed-visit alert, and
// another agent blocked from someone else's visit. Fake numbers +91 90000 6XXXX; everything is removed afterwards.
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
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async () => 'job') }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('visits in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const stamp = Number(String(Date.now()).slice(-4));
  const phone = (n: number) => `+919000060${String((stamp + n) % 10000).padStart(4, '0')}`.slice(0, 13);
  let orgId = '';
  const users: Record<string, string> = {};
  const leadIds = new Set<string>();
  const contactIds = new Set<string>();
  const visitIds = new Set<string>();
  let listing: { id: string; lat: number; lng: number } = { id: '', lat: 0, lng: 0 };

  function sessionAs(key: string, role: RoleKey): Session {
    return {
      sessionId: 'test', userId: users[key]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${key}`,
      email: `${key}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  }

  async function newLead(n: number, ownerKey: string): Promise<string> {
    const { captureLead } = await import('@/modules/leads/capture');
    const r = await captureLead({ orgId, source: 'website', name: 'Visit Test Lead', phone: phone(n), consent: { purposes: ['data_processing', 'transactional'] } });
    leadIds.add(r.leadId);
    contactIds.add(r.contactId);
    await owner`update leads set owner_user_id = ${users[ownerKey]!} where id = ${r.leadId}`;
    return r.leadId;
  }

  async function stageKey(leadId: string): Promise<string> {
    const [r] = await owner`select s.key from leads l join stages s on s.id = l.stage_id where l.id = ${leadId}`;
    return r!.key as string;
  }

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    for (const k of ['asha', 'ravi', 'manager']) {
      const [u] = await owner`select id from users where organisation_id = ${orgId} and email = ${`${k}@example.com`}`;
      users[k] = u!.id as string;
    }
    const [l] = await owner`select id, lat, lng from listings where organisation_id = ${orgId} and deleted_at is null and lat is not null and status = 'available' order by code limit 1`;
    listing = { id: l!.id as string, lat: Number(l!.lat), lng: Number(l!.lng) };
  });

  afterAll(async () => {
    const leads = [...leadIds];
    const visits = (await owner`select id from visits where lead_id = any(${leads}::uuid[])`).map((r) => r.id as string);
    for (const v of visitIds) if (!visits.includes(v)) visits.push(v);
    if (visits.length) {
      await owner`delete from reminders where entity_id = any(${visits}::uuid[])`;
      await owner`delete from notifications where entity_id = any(${visits}::uuid[])`;
      await owner`delete from visit_feedback where visit_id = any(${visits}::uuid[])`;
      await owner`delete from visit_listings where visit_id = any(${visits}::uuid[])`;
      await owner`delete from audit_logs where entity_id = any(${visits}::uuid[])`.catch(() => {});
      await owner`delete from visits where id = any(${visits}::uuid[])`;
    }
    if (leads.length) {
      for (const t of ['activities', 'utm_touches', 'lead_enquiries', 'assignment_log', 'stage_history', 'lead_scores', 'tasks', 'matches']) {
        await owner.unsafe(`delete from ${t} where lead_id = any($1::uuid[])`, [leads]);
      }
      await owner`delete from taggings where entity_id = any(${leads}::uuid[])`;
      await owner`delete from leads where id = any(${leads}::uuid[])`;
      await owner`update contacts set deleted_at = now(), primary_email = null where id = any(${[...contactIds]}::uuid[])`;
    }
    await owner`update listings set visit_count = greatest(visit_count - 1, 0) where id = ${listing.id} and last_visited_at > now() - interval '1 hour'`;
    await owner.end();
  });

  it('books in one call from the booking context, queues reminders and moves the stage', async () => {
    const leadId = await newLead(1, 'asha');
    current.session = sessionAs('asha', 'agent');
    const { fetchBookingContext, bookVisit } = await import('@/modules/visits/actions');
    const ctx = await fetchBookingContext(leadId, undefined, listing.id);
    expect(ctx).not.toBeNull();
    expect(ctx!.agent.id).toBe(users.asha);
    expect(ctx!.slots.length).toBeGreaterThan(0);
    expect(ctx!.preselected).toEqual([listing.id]);

    const slot = ctx!.slots[1] ?? ctx!.slots[0]!;
    const res = await bookVisit({ leadId, start: slot.start, listingIds: ctx!.preselected });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    visitIds.add(res.data.id);
    expect(res.data.code).toMatch(/^VIS-\d{4}-\d{4}$/);
    expect(await stageKey(leadId)).toBe('visit_scheduled');

    const [v] = await owner`select status, agent_user_id, reschedule_token, booked_via from visits where id = ${res.data.id}`;
    expect(v).toMatchObject({ status: 'scheduled', agent_user_id: users.asha, booked_via: 'crm' });
    expect(String(v!.reschedule_token).length).toBeGreaterThanOrEqual(20);
    const rem = await owner`select entity_type, channel from reminders where entity_id = ${res.data.id} and status = 'pending'`;
    expect(rem.some((r) => r.entity_type === 'visit_missed')).toBe(true);
    expect(rem.some((r) => r.channel === 'whatsapp')).toBe(true);
    const [act] = await owner`select title from activities where ref_id = ${res.data.id} and type = 'visit'`;
    expect(String(act!.title)).toContain('Site visit booked');

    // Same agent, same slot: refused.
    const lead2 = await newLead(2, 'asha');
    const clash = await bookVisit({ leadId: lead2, start: slot.start });
    expect(clash.ok).toBe(false);
  });

  it('lets the client move the visit from the link, only to offered slots', async () => {
    const [v] = await owner`select v.id, v.reschedule_token as t, v.scheduled_start as s from visits v where v.lead_id = any(${[...leadIds]}::uuid[]) order by v.created_at limit 1`;
    const { publicVisit } = await import('@/modules/visits/queries');
    const { clientReschedule } = await import('@/modules/visits/public-actions');
    const pv = await publicVisit(v!.t as string);
    expect(pv?.canChange).toBe(true);
    expect(pv?.clientFirstName).toBe('Visit');
    const bad = await clientReschedule({ token: v!.t as string, start: new Date(Date.now() + 3 * 3_600_000 + 7 * 60_000).toISOString() });
    expect(bad.ok).toBe(false);
    const target = pv!.slots.find((s) => s.start !== new Date(v!.s as Date).toISOString())!;
    const ok = await clientReschedule({ token: v!.t as string, start: target.start });
    expect(ok.ok).toBe(true);
    const [after] = await owner`select scheduled_start as s from visits where id = ${v!.id}`;
    expect(new Date(after!.s as Date).toISOString()).toBe(target.start);
    expect(await publicVisit('not-a-real-token-at-all')).toBeNull();
  });

  it('blocks another agent, checks in with distance (idempotent), and feedback closes the loop', async () => {
    const [v] = await owner`select id, lead_id from visits where lead_id = any(${[...leadIds]}::uuid[]) order by created_at limit 1`;
    const { cancelVisit, checkInVisit, submitVisitFeedback, fetchVisit } = await import('@/modules/visits/actions');

    current.session = sessionAs('ravi', 'agent');
    const denied = await cancelVisit({ id: v!.id as string });
    expect(denied.ok).toBe(false);

    current.session = sessionAs('asha', 'agent');
    const ci = await checkInVisit({ id: v!.id as string, lat: listing.lat + 0.0005, lng: listing.lng });
    expect(ci.ok).toBe(true);
    if (!ci.ok) return;
    expect(ci.data.distanceM).toBeGreaterThan(30);
    expect(ci.data.distanceM).toBeLessThan(80);
    expect(ci.data.far).toBe(false);
    const again = await checkInVisit({ id: v!.id as string, lat: 0, lng: 0 });
    expect(again.ok && again.data.replay).toBe(true);

    const dto = await fetchVisit(v!.id as string);
    expect(dto?.status).toBe('checked_in');
    const fb = await submitVisitFeedback({
      id: v!.id as string,
      items: dto!.listings.map((l) => ({ visitListingId: l.id, listingId: l.listingId, shown: true, interestLevel: 4, budgetReaction: 'stretch' as const })),
      nextStep: 'second_visit',
      comments: 'Liked the view',
    });
    expect(fb.ok).toBe(true);
    if (!fb.ok) return;
    expect(fb.data.stage).toBe('Site visit done');
    expect(fb.data.followUpId).toBeTruthy();
    expect(await stageKey(v!.lead_id as string)).toBe('visit_done');
    const [row] = await owner`select status, check_out_at from visits where id = ${v!.id}`;
    expect(row!.status).toBe('completed');
    const [f] = await owner`select interest_level, budget_reaction, next_step from visit_feedback where visit_id = ${v!.id}`;
    expect(f).toMatchObject({ interest_level: 4, budget_reaction: 'stretch', next_step: 'second_visit' });
    const [l] = await owner`select visits_count from leads where id = ${v!.lead_id}`;
    expect(Number(l!.visits_count)).toBe(1);
    const second = await submitVisitFeedback({ id: v!.id as string });
    expect(second.ok).toBe(false);
  });

  it('worker sends due reminders and raises the missed-visit alert to agent and manager', async () => {
    const leadId = await newLead(3, 'asha');
    current.session = sessionAs('asha', 'agent');
    const { bookVisit } = await import('@/modules/visits/actions');
    const start = new Date(Date.now() + 26 * 3_600_000);
    const res = await bookVisit({ leadId, start: start.toISOString(), listingIds: [listing.id], force: true });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    visitIds.add(res.data.id);
    // Pretend the visit started 40 minutes ago with no check-in: make every reminder due.
    await owner`update visits set scheduled_start = now() - interval '40 minutes', scheduled_end = now() + interval '20 minutes' where id = ${res.data.id}`;
    await owner`update reminders set send_at = now() - interval '1 minute' where entity_id = ${res.data.id} and status = 'pending'`;
    const { visitReminderTick } = await import('@/modules/visits/jobs');
    const out = await visitReminderTick();
    expect(out.missed).toBeGreaterThanOrEqual(1);
    expect(out.sent).toBeGreaterThanOrEqual(2);
    const left = await owner`select count(*)::int as n from reminders where entity_id = ${res.data.id} and status = 'pending'`;
    expect(left[0]!.n).toBe(0);
    const notes = await owner`select user_id, type from notifications where entity_id = ${res.data.id} and type = 'visit.missed'`;
    const to = notes.map((n) => n.user_id as string);
    expect(to).toContain(users.asha);
    expect(to).toContain(users.manager);
    const [wa] = await owner`select count(*)::int as n from activities where ref_id = ${res.data.id} and type = 'whatsapp'`;
    expect(wa!.n).toBeGreaterThanOrEqual(1);
  });
});
