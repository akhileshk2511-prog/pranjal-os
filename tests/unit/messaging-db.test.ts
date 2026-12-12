// M7 lane A against the seeded database as app_user (RLS on): WhatsApp to a lead through the mock (window rules,
// templates, receipts, replies, first contact, timeline), inbox visibility by role, internal notes, CTWA leads from
// the WhatsApp webhook path, Instagram keyword auto replies and repeat deliveries. Fake numbers +91 90000 8XXXX only;
// everything created here is removed afterwards.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import type { WaEvent } from '@/integrations/whatsapp/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

const current: { session: Session | null } = { session: null };
const enqueued: { name: string; payload: { event?: WaEvent } }[] = [];
const published: { topic: string; event: string; data: unknown }[] = [];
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
  publish: vi.fn(async (topic: string, event: string, data: unknown) => {
    published.push({ topic, event, data });
  }),
  toastUser: vi.fn(async () => {}),
  topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}`, board: (o: string, p: string) => `org:${o}:board:${p}` },
}));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));
vi.mock('@/lib/jobs', () => ({
  enqueue: vi.fn(async (name: string, payload: { event?: WaEvent }) => {
    enqueued.push({ name, payload });
    return 'job';
  }),
}));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;
const tick = () => new Promise((r) => setTimeout(r, 30));

run('messaging and the unified inbox in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const stamp = Number(String(Date.now()).slice(-3));
  // Last digit 4: the mock reads and replies. Last digit 9: read, no reply.
  const phone = (n: number, last = 4) => `+91900008${String((stamp * 10 + n) % 1000).padStart(3, '0')}${last}`;
  const igHandle = `m7test.${stamp}`;
  let orgId = '';
  const userIds: Partial<Record<RoleKey, string>> = {};
  const agents: string[] = [];
  const leadIds = new Set<string>();
  const contactIds = new Set<string>();
  const addresses = new Set<string>();

  function sessionAs(role: RoleKey, userId = userIds[role]!): Session {
    return {
      sessionId: 'test', userId, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${role}`,
      email: `${role}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  }

  async function newLead(p: string, ownerId: string, dnc = false): Promise<{ leadId: string; contactId: string }> {
    const { captureLead } = await import('@/modules/leads/capture');
    const r = await captureLead({ orgId, source: 'website', name: 'Inbox Test Lead', phone: p, consent: { purposes: ['data_processing', 'transactional'] } });
    leadIds.add(r.leadId);
    contactIds.add(r.contactId);
    addresses.add(p);
    await owner`update leads set owner_user_id = ${ownerId}, first_contacted_at = null, time_to_first_contact_seconds = null where id = ${r.leadId}`;
    if (dnc) await owner`update contacts set do_not_contact = true where id = ${r.contactId}`;
    enqueued.length = 0; // capture's own jobs (SLA, scoring) are not ours
    return { leadId: r.leadId, contactId: r.contactId };
  }

  async function drain(): Promise<void> {
    const { processWhatsAppEvent } = await import('@/modules/messaging/processor');
    const events = enqueued.splice(0).filter((e) => e.name === 'whatsapp.event').map((e) => e.payload.event!);
    events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    for (const ev of events) await processWhatsAppEvent(ev);
  }

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const rows = await owner`select u.id, r.key from users u join roles r on r.id = u.role_id where u.organisation_id = ${orgId} and u.deleted_at is null and u.is_active order by u.email`;
    for (const r of rows) {
      userIds[r.key as RoleKey] ??= r.id as string;
      if (r.key === 'agent') agents.push(r.id as string);
    }
    const [t] = await owner`select count(*)::int as n from message_templates where organisation_id = ${orgId} and channel = 'whatsapp' and approval = 'approved' and deleted_at is null`;
    if (!t || Number(t.n) === 0) throw new Error('Seed WhatsApp templates first (src/db/seed/messaging.ts)');
  });

  afterAll(async () => {
    const leads = [...leadIds];
    const contacts = [...contactIds];
    const addrs = [...addresses, igHandle];
    await owner`delete from activities where ref_table = 'messages' and ref_id in (select m.id from messages m join conversations c on c.id = m.conversation_id where c.channel_address = any(${addrs}))`;
    await owner`delete from conversations where channel_address = any(${addrs})`;
    if (leads.length) {
      for (const t of ['activities', 'utm_touches', 'lead_enquiries', 'assignment_log', 'stage_history', 'lead_scores', 'tasks']) {
        await owner.unsafe(`delete from ${t} where lead_id = any($1::uuid[])`, [leads]);
      }
      await owner`delete from taggings where entity_id = any(${leads}::uuid[])`;
      await owner`delete from leads where id = any(${leads}::uuid[])`;
    }
    await owner`delete from inbound_events where provider = 'ctwa' and idempotency_key like ${'msg:wamid.m7test.%'}`;
    if (contacts.length) await owner`update contacts set deleted_at = now(), primary_email = null where id = any(${contacts}::uuid[])`;
    await owner.end();
  });

  it('WhatsApps a lead: template only until the customer writes, then free text; ticks, reply, first contact and timeline', async () => {
    const p = phone(1);
    const { leadId } = await newLead(p, agents[0]!);
    const { openLeadConversation, sendMessage } = await import('@/modules/messaging/actions');
    current.session = sessionAs('agent', agents[0]!);
    const open = await openLeadConversation({ leadId });
    expect(open.ok).toBe(true);
    if (!open.ok) return;
    const convId = open.data.conversation.id;
    expect(JSON.stringify(open.data)).not.toContain(p.slice(-10));
    expect(open.data.conversation.addressMasked).toMatch(/X/);
    expect(open.data.templates.length).toBeGreaterThan(0);
    expect(open.data.templates[0]!.preview).not.toMatch(/\{\{/);

    const refused = await sendMessage({ kind: 'text', conversationId: convId, body: 'Hello' });
    expect(refused).toMatchObject({ ok: false, error: expect.stringMatching(/24 hour window/) });

    const tpl = open.data.templates.find((t) => t.name === 'inbox_follow_up') ?? open.data.templates[0]!;
    const sent = await sendMessage({ kind: 'template', conversationId: convId, templateId: tpl.id });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.data).toMatchObject({ status: 'sent', direction: 'outbound', templateName: tpl.name });
    expect(sent.data.body).toContain('Inbox');
    const [lead] = await owner`select first_contacted_at, status from leads where id = ${leadId}`;
    expect(lead!.first_contacted_at).not.toBeNull();
    const [act] = await owner`select type, title from activities where ref_table = 'messages' and ref_id = ${sent.data.id}`;
    expect(act).toMatchObject({ type: 'whatsapp' });

    expect(enqueued.filter((e) => e.name === 'whatsapp.event').map((e) => (e.payload.event!.type === 'status' ? e.payload.event!.status : 'reply'))).toEqual(['delivered', 'read', 'reply']);
    await drain();
    await tick();
    const [msg] = await owner`select status, delivered_at, read_at from messages where id = ${sent.data.id}`;
    expect(msg!.status).toBe('read');
    expect(msg!.read_at).not.toBeNull();
    const [conv] = await owner`select unread_count, last_inbound_at, assigned_user_id from conversations where id = ${convId}`;
    expect(conv!.unread_count).toBe(1);
    expect(conv!.last_inbound_at).not.toBeNull();
    expect(conv!.assigned_user_id).toBe(agents[0]);
    expect(published.some((x) => x.topic === `org:${orgId}:inbox` && x.event === 'inbox.message')).toBe(true);
    expect(published.some((x) => x.event === 'inbox.status')).toBe(true);
    const [inAct] = await owner`select count(*)::int as n from activities where lead_id = ${leadId} and type = 'whatsapp' and meta->>'direction' = 'inbound'`;
    expect(inAct!.n).toBe(1);

    const text = await sendMessage({ kind: 'text', conversationId: convId, body: 'Thanks, shall we visit on Saturday?' });
    expect(text.ok).toBe(true);
    const [after] = await owner`select unread_count from conversations where id = ${convId}`;
    expect(after!.unread_count).toBe(0);
    enqueued.length = 0;
  });

  it('internal notes stay internal: no send, no timeline entry', async () => {
    const p = phone(2, 9);
    const { leadId } = await newLead(p, agents[0]!);
    const { openLeadConversation, sendMessage } = await import('@/modules/messaging/actions');
    current.session = sessionAs('agent', agents[0]!);
    const open = await openLeadConversation({ leadId });
    if (!open.ok) throw new Error(open.error);
    const note = await sendMessage({ kind: 'note', conversationId: open.data.conversation.id, body: 'Owner prefers families' });
    expect(note.ok && note.data.isInternalNote).toBe(true);
    expect(enqueued).toHaveLength(0);
    const [a] = await owner`select count(*)::int as n from activities where lead_id = ${leadId} and ref_table = 'messages'`;
    expect(a!.n).toBe(0);
    const [l] = await owner`select first_contacted_at from leads where id = ${leadId}`;
    expect(l!.first_contacted_at).toBeNull();
  });

  it('refuses to message a contact who asked not to be contacted', async () => {
    const p = phone(3);
    const { leadId } = await newLead(p, agents[0]!, true);
    const { openLeadConversation, sendMessage } = await import('@/modules/messaging/actions');
    current.session = sessionAs('agent', agents[0]!);
    const open = await openLeadConversation({ leadId });
    if (!open.ok) throw new Error(open.error);
    expect(open.data.doNotContact).toBe(true);
    const r = await sendMessage({ kind: 'template', conversationId: open.data.conversation.id, templateId: open.data.templates[0]!.id });
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/not to be contacted/) });
  });

  it('an unknown sender lands unassigned; agents see unassigned and their own, not a colleague\'s', async () => {
    const { processWhatsAppEvent } = await import('@/modules/messaging/processor');
    const stranger = phone(4);
    addresses.add(stranger);
    const ev: WaEvent = { type: 'message', provider: 'mock', orgId, externalId: `wamid.m7test.${stamp}.4`, from: stranger, at: new Date().toISOString(), kind: 'text', text: 'Hi, is the shop available?', profileName: 'Walk Up' };
    const r1 = await processWhatsAppEvent(ev);
    expect(r1.applied).toBe(true);
    const again = await processWhatsAppEvent(ev);
    expect(again.applied).toBe(false); // repeat delivery
    const [c] = await owner`select id, assigned_user_id, lead_id, unread_count from conversations where channel_address = ${stranger}`;
    expect(c).toMatchObject({ assigned_user_id: null, lead_id: null, unread_count: 1 });

    // A colleague's lead conversation.
    const p2 = phone(5);
    const { leadId } = await newLead(p2, agents[1] ?? agents[0]!);
    const { openLeadConversation, loadConversations, loadThread } = await import('@/modules/messaging/actions');
    current.session = sessionAs('director');
    const theirs = await openLeadConversation({ leadId });
    if (!theirs.ok) throw new Error(theirs.error);
    await owner`update conversations set assigned_user_id = ${agents[1] ?? agents[0]!} where id = ${theirs.data.conversation.id}`;

    current.session = sessionAs('caller');
    const list = await loadConversations({ filter: { view: 'unassigned', q: 'Hi, is the shop' } });
    expect(list.ok && list.data.items.some((x) => x.id === c!.id)).toBe(true);
    const all = await loadConversations({ filter: { view: 'all', channel: 'whatsapp' } });
    expect(all.ok && all.data.items.some((x) => x.id === theirs.data.conversation.id)).toBe(false);
    expect((await loadThread({ id: theirs.data.conversation.id })).ok).toBe(false);

    current.session = sessionAs('director');
    const d = await loadThread({ id: theirs.data.conversation.id });
    expect(d.ok).toBe(true);
  });

  it('agents can only take conversations themselves; directors can assign anyone', async () => {
    const stranger = phone(6);
    addresses.add(stranger);
    const { processWhatsAppEvent } = await import('@/modules/messaging/processor');
    const r = await processWhatsAppEvent({ type: 'message', provider: 'mock', orgId, externalId: `wamid.m7test.${stamp}.6`, from: stranger, at: new Date().toISOString(), kind: 'text', text: 'Hello' });
    const id = r.conversationId!;
    const { assignConversation } = await import('@/modules/messaging/actions');
    current.session = sessionAs('agent', agents[0]!);
    expect((await assignConversation({ id, userId: agents[1] ?? userIds.director! })).ok).toBe(false);
    const mine = await assignConversation({ id, userId: agents[0]! });
    expect(mine.ok && mine.data.assignedUserId).toBe(agents[0]);
    current.session = sessionAs('director');
    const re = await assignConversation({ id, userId: userIds.director! });
    expect(re.ok && re.data.assignedUserId).toBe(userIds.director);
  });

  it('a click-to-WhatsApp first message creates the lead through the lead pipeline and links the conversation', async () => {
    const p = phone(7);
    addresses.add(p);
    const { processWhatsAppEvent } = await import('@/modules/messaging/processor');
    const r = await processWhatsAppEvent({
      type: 'message', provider: 'mock', orgId, externalId: `wamid.m7test.${stamp}.7`, from: p, at: new Date().toISOString(), kind: 'text',
      text: 'Is the 2 BHK available? (sample)', profileName: 'Ctwa Sample', referral: { source_type: 'ad', source_id: 'mock_ad_ctwa_5', headline: '2 BHK Oshiwara rentals (sample)', ctwa_clid: 'clid' },
    });
    expect(r.applied).toBe(true);
    const [c] = await owner`select c.lead_id, l.contact_id, l.source_id from conversations c left join leads l on l.id = c.lead_id where c.channel_address = ${p}`;
    expect(c!.lead_id).not.toBeNull();
    leadIds.add(c!.lead_id as string);
    contactIds.add(c!.contact_id as string);
    const [ev] = await owner`select status from inbound_events where provider = 'ctwa' and idempotency_key = ${`msg:wamid.m7test.${stamp}.7`}`;
    expect(ev!.status).toBe('processed');
  });

  it('Instagram DMs with a keyword get an instant auto reply', async () => {
    const { simulateInbound } = await import('@/modules/messaging/actions');
    current.session = sessionAs('director');
    const r = await simulateInbound({ channel: 'instagram_dm', from: igHandle, text: 'PRICE please' });
    expect(r.ok).toBe(true);
    const rows = await owner`select m.direction, m.body from messages m join conversations c on c.id = m.conversation_id where c.channel_address = ${igHandle} order by m.created_at`;
    expect(rows.map((x) => x.direction)).toEqual(['inbound', 'outbound']);
    expect(rows[1]!.body).toMatch(/budget/);
    const { matchKeyword } = await import('@/modules/messaging/instagram');
    expect(matchKeyword('what is the price?')?.keyword).toBe('price');
    expect(matchKeyword('surprise')).toBeNull();
  });
});
