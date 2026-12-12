// M6 lane C against the seeded database as app_user (RLS on): a caller places a mock call (masked number only),
// the scripted mock events run through the processor (first contact, timeline, recording), the outcome creates a
// follow-up, a missed inbound call creates a callback task, and calling lists enforce 140-series and DND.
// Fake numbers +91 90000 5XXXX; everything created here is removed afterwards.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import type { TelephonyEvent } from '@/integrations/telephony/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

const current: { session: Session | null } = { session: null };
const enqueued: { name: string; payload: { event?: TelephonyEvent } }[] = [];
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
vi.mock('@/lib/jobs', () => ({
  enqueue: vi.fn(async (name: string, payload: { event?: TelephonyEvent }) => {
    enqueued.push({ name, payload });
    return 'job';
  }),
}));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('calls and calling lists in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const stamp = Number(String(Date.now()).slice(-3));
  // Last digit 4: the mock answers. Last digit 0: no answer.
  const phone = (n: number, last = 4) => `+91900005${String((stamp * 10 + n) % 1000).padStart(3, '0')}${last}`;
  let orgId = '';
  const userIds: Partial<Record<RoleKey, string>> = {};
  const leadIds = new Set<string>();
  const contactIds = new Set<string>();
  const queueIds = new Set<string>();

  function sessionAs(role: RoleKey): Session {
    return {
      sessionId: 'test', userId: userIds[role]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${role}`,
      email: `${role}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  }

  async function newLead(p: string, ownerRole: RoleKey): Promise<{ leadId: string; contactId: string }> {
    const { captureLead } = await import('@/modules/leads/capture');
    const r = await captureLead({ orgId, source: 'website', name: 'Calls Test Lead', phone: p, consent: { purposes: ['data_processing', 'transactional'] } });
    leadIds.add(r.leadId);
    contactIds.add(r.contactId);
    await owner`update leads set owner_user_id = ${userIds[ownerRole]!}, first_contacted_at = null, time_to_first_contact_seconds = null where id = ${r.leadId}`;
    return { leadId: r.leadId, contactId: r.contactId };
  }

  async function drain(): Promise<void> {
    const { processTelephonyEvent } = await import('@/modules/calls/processor');
    const events = enqueued.splice(0).filter((e) => e.name === 'telephony.event').map((e) => e.payload.event!);
    events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    for (const ev of events) await processTelephonyEvent(ev);
  }

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const rows = await owner`select u.id, r.key from users u join roles r on r.id = u.role_id where u.organisation_id = ${orgId} and u.deleted_at is null and u.is_active order by u.email`;
    for (const r of rows) userIds[r.key as RoleKey] ??= r.id as string;
    // A caller nobody else's tests use (the dialer tests use the first caller).
    const [c5] = await owner`select id from users where organisation_id = ${orgId} and email = 'caller5@example.com'`;
    if (c5) userIds.caller = c5.id as string;
    const [d] = await owner`select count(*)::int as n from dispositions where organisation_id = ${orgId}`;
    if (!d || Number(d.n) === 0) throw new Error('Seed dispositions first (pnpm db:seed)');
  });

  afterAll(async () => {
    const leads = [...leadIds];
    const contacts = [...contactIds];
    const queues = [...queueIds];
    if (queues.length) {
      await owner`delete from calls where queue_id = any(${queues}::uuid[])`;
      await owner`delete from call_queues where id = any(${queues}::uuid[])`;
    }
    if (leads.length || contacts.length) {
      const callIds = (await owner`select id from calls where lead_id = any(${leads}::uuid[]) or contact_id = any(${contacts}::uuid[])`).map((r) => r.id as string);
      if (callIds.length) {
        const media = (await owner`select media_id from call_recordings where call_id = any(${callIds}::uuid[]) and media_id is not null`).map((r) => r.media_id as string);
        await owner`delete from call_recordings where call_id = any(${callIds}::uuid[])`;
        await owner`delete from calls where id = any(${callIds}::uuid[])`;
        if (media.length) await owner`delete from media where id = any(${media}::uuid[])`;
      }
      for (const t of ['activities', 'utm_touches', 'lead_enquiries', 'assignment_log', 'stage_history', 'lead_scores', 'tasks']) {
        await owner.unsafe(`delete from ${t} where lead_id = any($1::uuid[])`, [leads]);
      }
      await owner`delete from notifications where entity_type = 'task' and created_at > now() - interval '1 hour' and title like 'Missed call%'`.catch(() => {});
      await owner`delete from taggings where entity_id = any(${leads}::uuid[])`;
      await owner`delete from leads where id = any(${leads}::uuid[])`;
      await owner`delete from suppression_list where source like 'call:%' and created_at > now() - interval '1 hour'`;
      await owner`update contacts set deleted_at = now(), primary_email = null where id = any(${contacts}::uuid[])`;
    }
    await owner.end();
  });

  it('caller places a mock call: masked only, recording on the timeline, first contact set, outcome adds a follow-up', async () => {
    const p = phone(1);
    const { leadId } = await newLead(p, 'caller');
    const { startCall, setDisposition, listDispositions } = await import('@/modules/calls/actions');
    current.session = sessionAs('caller');
    const res = await startCall({ leadId });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const digits = p.replace(/\D/g, '').slice(-10);
    expect(JSON.stringify(res.data)).not.toContain(digits);
    expect(JSON.stringify(res.data)).not.toContain(digits.slice(-5));
    expect(res.data.maskedNumber).toMatch(/^\+91 9XXXX XX\d{3}$/);
    // A second call while the first is live is refused.
    expect((await startCall({ leadId })).ok).toBe(false);

    expect(enqueued.filter((e) => e.name === 'telephony.event').map((e) => e.payload.event!.type)).toEqual(['call.ringing', 'call.answered', 'call.ended', 'recording.ready']);
    await drain();

    const [call] = await owner`select status, answered_at, talk_seconds, user_id from calls where id = ${res.data.callId}`;
    expect(call).toMatchObject({ status: 'completed', user_id: userIds.caller });
    expect(Number(call!.talk_seconds)).toBeGreaterThan(0);
    const [lead] = await owner`select first_contacted_at, status from leads where id = ${leadId}`;
    expect(lead!.first_contacted_at).not.toBeNull();
    expect(lead!.status).toBe('open');
    const [act] = await owner`select meta, title from activities where ref_table = 'calls' and ref_id = ${res.data.callId}`;
    expect(act!.title).toBe('Outgoing call: Connected');
    expect((act!.meta as { recordingUrl: string }).recordingUrl).toBe(`/api/calls/${res.data.callId}/recording`);
    const [rec] = await owner`select media_id from call_recordings where call_id = ${res.data.callId}`;
    expect(rec!.media_id).not.toBeNull();

    // Replaying the events changes nothing (idempotent).
    const { processTelephonyEvent } = await import('@/modules/calls/processor');
    const r2 = await processTelephonyEvent({ type: 'call.answered', provider: 'mock', providerCallId: `mock_${res.data.callId}`, direction: 'outbound', from: '', to: '', at: new Date().toISOString() });
    expect(r2.applied).toBe(false);
    const [{ n: recs }] = (await owner`select count(*)::int as n from call_recordings where call_id = ${res.data.callId}`) as unknown as [{ n: number }];
    expect(recs).toBe(1);

    const opts = await listDispositions();
    const interested = opts.find((o) => o.key === 'interested')!;
    const out = await setDisposition({ callId: res.data.callId, dispositionId: interested.id, notes: 'Wants a 2 BHK in Lokhandwala' });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.data.taskId).toBeTruthy();
    const [act2] = await owner`select meta, body from activities where ref_table = 'calls' and ref_id = ${res.data.callId}`;
    expect((act2!.meta as { dispositionLabel: string }).dispositionLabel).toBe('Interested');
    expect(act2!.body).toBe('Wants a 2 BHK in Lokhandwala');
  });

  it('an end event with talk time completes the call even when it is processed before the answered event', async () => {
    const p = phone(7);
    const { leadId } = await newLead(p, 'caller');
    const { startCall } = await import('@/modules/calls/actions');
    current.session = sessionAs('caller');
    const res = await startCall({ leadId });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { processTelephonyEvent } = await import('@/modules/calls/processor');
    const events = enqueued.splice(0).filter((e) => e.name === 'telephony.event').map((e) => e.payload.event!);
    const order = ['call.ringing', 'call.ended', 'call.answered', 'recording.ready'];
    events.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    for (const ev of events) await processTelephonyEvent(ev);
    const [call] = await owner`select status, answered_at, talk_seconds from calls where id = ${res.data.callId}`;
    expect(call!.status).toBe('completed');
    expect(call!.answered_at).not.toBeNull();
    expect(Number(call!.talk_seconds)).toBeGreaterThan(0);
    const [lead] = await owner`select first_contacted_at from leads where id = ${leadId}`;
    expect(lead!.first_contacted_at).not.toBeNull();
  });

  it('first contact is not set when nobody answers', async () => {
    const p = phone(2, 0);
    const { leadId } = await newLead(p, 'caller');
    const { startCall } = await import('@/modules/calls/actions');
    current.session = sessionAs('caller');
    const res = await startCall({ leadId });
    expect(res.ok).toBe(true);
    await drain();
    const [lead] = await owner`select first_contacted_at from leads where id = ${leadId}`;
    expect(lead!.first_contacted_at).toBeNull();
    if (res.ok) {
      const [c] = await owner`select status from calls where id = ${res.data.callId}`;
      expect(c!.status).toBe('no_answer');
    }
  });

  it('a caller cannot call a lead outside their scope', async () => {
    const { leadId } = await newLead(phone(3), 'agent');
    const { startCall } = await import('@/modules/calls/actions');
    current.session = sessionAs('caller');
    const res = await startCall({ leadId });
    expect(res.ok).toBe(false);
  });

  it('a missed inbound call creates one callback task for the owner', async () => {
    const p = phone(4);
    const { leadId } = await newLead(p, 'agent');
    const { processTelephonyEvent } = await import('@/modules/calls/processor');
    const id = `mock_in_test_${stamp}_a`;
    const base = { provider: 'mock' as const, providerCallId: id, orgId, direction: 'inbound' as const, from: p, to: '+912240000100' };
    await processTelephonyEvent({ ...base, type: 'call.ringing', at: new Date().toISOString() });
    await processTelephonyEvent({ ...base, type: 'call.missed', at: new Date().toISOString(), endReason: 'no_answer' });
    const [c] = await owner`select status, lead_id from calls where provider_call_id = ${id}`;
    expect(c).toMatchObject({ status: 'missed', lead_id: leadId });
    const tasks = await owner`select assignee_id, type from tasks where lead_id = ${leadId} and source = 'missed_call' and status = 'open'`;
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ assignee_id: userIds.agent, type: 'callback' });
    const [act] = await owner`select title from activities where ref_table = 'calls' and lead_id = ${leadId}`;
    expect(act!.title).toBe('Missed call');
  });

  it('an unknown number that rings and hangs up becomes a new lead with a callback task', async () => {
    const p = phone(5);
    const { processTelephonyEvent } = await import('@/modules/calls/processor');
    const id = `mock_in_test_${stamp}_b`;
    const base = { provider: 'mock' as const, providerCallId: id, orgId, direction: 'inbound' as const, from: p, to: '+912240000100' };
    await processTelephonyEvent({ ...base, type: 'call.missed', at: new Date().toISOString(), endReason: 'no_answer' });
    const [c] = await owner`select lead_id, contact_id, status from calls where provider_call_id = ${id}`;
    expect(c!.status).toBe('missed');
    leadIds.add(c!.lead_id as string);
    contactIds.add(c!.contact_id as string);
    const tasks = await owner`select id from tasks where lead_id = ${c!.lead_id} and source = 'missed_call'`;
    expect(tasks.length).toBeGreaterThanOrEqual(1);
  });

  it('cold lists need a 140-series ID and get DND scrubbed; callers claim masked items', async () => {
    const { createQueue, activateQueue, updateQueueSettings, claimNext } = await import('@/modules/call-queues/actions');
    current.session = sessionAs('sales_manager');
    const rows = [phone(6), phone(7), `+91900005${String(stamp % 100).padStart(2, '0')}13`, phone(6)].map((ph, i) => ({ name: `Owner ${i}`, phone: ph }));
    const created = await createQueue({ name: `Test cold ${stamp}`, listKind: 'cold', source: { kind: 'upload', rows }, memberIds: [userIds.caller!], distribute: false });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    queueIds.add(created.data.id);
    expect(created.data).toMatchObject({ items: 3, duplicates: 1 });

    const blocked = await activateQueue({ queueId: created.data.id });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toContain('140-series');

    expect((await updateQueueSettings({ queueId: created.data.id, uses140Series: true, callerIdNumber: '1409000001' })).ok).toBe(true);
    const live = await activateQueue({ queueId: created.data.id });
    expect(live.ok).toBe(true);
    if (live.ok) expect(live.data.scrub).toEqual({ checked: 3, blocked: 1 });

    current.session = sessionAs('caller');
    const item = await claimNext({ queueId: created.data.id });
    expect(item.ok).toBe(true);
    if (item.ok) {
      expect(item.data?.maskedPhone).toMatch(/X/);
      expect(JSON.stringify(item.data)).not.toMatch(/\+91900005/);
    }
  });
});
