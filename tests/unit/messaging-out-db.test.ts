// M7 lane B against the seeded database as app_user (RLS on): share listings with tracked links, record opens
// (one timeline entry and one agent ping per quiet half hour), build and send a broadcast that skips an opted-out
// contact, and unsubscribe through a signed link. Fake numbers +91 9000 XXXXX9; everything is removed afterwards.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const published: { topic: string; event: string; data: unknown }[] = [];
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => {}) }));
vi.mock('@/lib/realtime/server', () => ({
  publish: vi.fn(async (topic: string, event: string, data: unknown) => {
    published.push({ topic, event, data });
  }),
  toastUser: vi.fn(async () => {}),
  topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}` },
}));
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async () => 'job') }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('shares and broadcasts in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const stamp = String(Date.now()).slice(-3);
  let orgId = '';
  let agentId = '';
  let ppId = '';
  const contactIds: string[] = [];
  const leadIds: string[] = [];
  const broadcastIds: string[] = [];
  let listingIds: string[] = [];

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= 'test-secret-at-least-16-chars';
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const [u] = await owner`select id from users where organisation_id = ${orgId} and email = 'asha@example.com'`;
    agentId = (u?.id ?? (await owner`select id from users where organisation_id = ${orgId} limit 1`)[0]!.id) as string;
    listingIds = (await owner`select id from listings where organisation_id = ${orgId} and status = 'available' and deleted_at is null order by code limit 2`).map((r) => r.id as string);
    const [stage] = await owner`select s.id as stage_id, s.pipeline_id from stages s join pipelines p on p.id = s.pipeline_id where p.organisation_id = ${orgId} order by s.position limit 1`;
    const [src] = await owner`select id from lead_sources where organisation_id = ${orgId} limit 1`;
    ppId = stage!.pipeline_id as string;
    // 21 contacts with leads: #0 for the share test, #1..#20 for the broadcast (#20 opted out on WhatsApp).
    for (let i = 0; i <= 20; i++) {
      // Last digit 9: the mock delivers and reads, no auto reply.
      const phone = `+919000${stamp}${String(i).padStart(2, '0')}9`;
      const [c] = await owner`insert into contacts (organisation_id, full_name, first_name, primary_phone, phone_normalized, primary_email)
        values (${orgId}, ${`Msg Test ${i}`}, ${`Msg${i}`}, ${phone}, ${phone.slice(-10)}, ${`msgtest${stamp}${i}@example.com`}) returning id`;
      contactIds.push(c!.id as string);
      const [l] = await owner`insert into leads (organisation_id, code, contact_id, pipeline_id, stage_id, source_id, intent, owner_user_id)
        values (${orgId}, ${`LT-${stamp}-${i}`}, ${c!.id}, ${ppId}, ${stage!.stage_id}, ${src!.id}, 'rent', ${agentId}) returning id`;
      leadIds.push(l!.id as string);
      await owner`insert into contact_consents (organisation_id, contact_id, purpose, status, source) values
        (${orgId}, ${c!.id}, 'marketing', 'granted', 'test:m7b'), (${orgId}, ${c!.id}, 'whatsapp', 'granted', 'test:m7b')`;
    }
    await owner`insert into suppression_list (organisation_id, channel, value, reason, source)
      select ${orgId}, 'whatsapp', primary_phone, 'opt_out', 'test:m7b' from contacts where id = ${contactIds[20]!}`;
  });

  afterAll(async () => {
    if (broadcastIds.length) {
      await owner`delete from broadcast_recipients where broadcast_id = any(${broadcastIds}::uuid[])`;
      await owner`update broadcasts set deleted_at = now() where id = any(${broadcastIds}::uuid[])`;
    }
    if (contactIds.length) {
      await owner`delete from tracked_link_events where link_id in (select id from tracked_links where contact_id = any(${contactIds}::uuid[]))`;
      await owner`update messages set tracked_link_id = null where contact_id = any(${contactIds}::uuid[])`;
      await owner`delete from tracked_links where contact_id = any(${contactIds}::uuid[])`;
      await owner`delete from broadcast_recipients where contact_id = any(${contactIds}::uuid[])`;
      await owner`delete from messages where contact_id = any(${contactIds}::uuid[])`;
      await owner`delete from conversations where contact_id = any(${contactIds}::uuid[])`;
      await owner`delete from activities where contact_id = any(${contactIds}::uuid[]) or lead_id = any(${leadIds}::uuid[])`;
      await owner`delete from segment_members where contact_id = any(${contactIds}::uuid[])`;
      await owner`delete from matches where lead_id = any(${leadIds}::uuid[])`;
      await owner`delete from leads where id = any(${leadIds}::uuid[])`;
      await owner`delete from suppression_list where source = 'test:m7b' or (source = 'unsubscribe_link' and value in (select primary_phone from contacts where id = any(${contactIds}::uuid[])))`;
      await owner`update contacts set deleted_at = now(), primary_phone = null, primary_email = null where id = any(${contactIds}::uuid[])`;
    }
    await owner`update listings set share_count = greatest(share_count - 1, 0) where id = any(${listingIds}::uuid[])`;
    await owner.end();
  });

  it('shares two listings on WhatsApp with tracked links and a timeline entry', async () => {
    const { withOrg } = await import('@/db/client');
    const { shareListings } = await import('@/modules/shares/service');
    const out = await withOrg({ orgId, userId: agentId }, (tx) => shareListings(tx, { orgId, userId: agentId }, { leadId: leadIds[0]!, listingIds, channel: 'whatsapp' }));
    expect(out.result.ok).toBe(true);
    if (!out.result.ok) return;
    expect(out.result.links).toHaveLength(2);
    expect(out.result.links[0]!.url).toMatch(/\/s\/[0-9A-Za-z]{10}$/);
    const [msg] = await owner`select body, channel, status, template_id from messages where id = ${out.result.messageId}`;
    expect(msg).toMatchObject({ channel: 'whatsapp', status: 'sent' });
    expect(msg!.template_id).not.toBeNull(); // no inbound in 24 hours, so the approved template is used
    expect(String(msg!.body)).toContain(out.result.links[1]!.url);
    expect(String(msg!.body)).not.toContain('—');
    expect(out.activity).toMatchObject({ type: 'listing_shared', leadId: leadIds[0] });
    const [n] = await owner`select count(*)::int as n from tracked_links where lead_id = ${leadIds[0]!} and shared_by = ${agentId}`;
    expect(n!.n).toBe(2);
  });

  it('records an open once per quiet half hour, then photo views', async () => {
    const { recordLinkEvent } = await import('@/modules/shares/track');
    const [link] = await owner`select code, id from tracked_links where lead_id = ${leadIds[0]!} order by created_at limit 1`;
    published.length = 0;
    await recordLinkEvent(link!.code as string, 'open', {}, { ip: '127.0.0.1', userAgent: 'vitest' });
    await recordLinkEvent(link!.code as string, 'open', {}, { ip: '127.0.0.1', userAgent: 'vitest' });
    await recordLinkEvent(link!.code as string, 'photo_view', { photoIndex: 2 }, { ip: '127.0.0.1', userAgent: 'vitest' });
    const [l] = await owner`select open_count, first_opened_at from tracked_links where id = ${link!.id}`;
    expect(l!.open_count).toBe(2);
    expect(l!.first_opened_at).not.toBeNull();
    const acts = await owner`select title from activities where lead_id = ${leadIds[0]!} and type = 'listing_opened'`;
    expect(acts).toHaveLength(1);
    expect(acts[0]!.title).toMatch(/^Msg0 opened /);
    expect(published.filter((p) => p.topic === `user:${agentId}` && p.event === 'share.opened')).toHaveLength(1);
    expect(published.filter((p) => p.topic === `user:${agentId}` && p.event === 'toast')).toHaveLength(1);
    const [ev] = await owner`select count(*)::int as n from tracked_link_events where link_id = ${link!.id} and event = 'photo_view'`;
    expect(ev!.n).toBe(1);
    expect((await recordLinkEvent('ZZZZZZZZZZ', 'open', {}, { ip: null, userAgent: null })).ok).toBe(false);
  });

  it('refuses a share to someone who opted out', async () => {
    const { withOrg } = await import('@/db/client');
    const { shareListings } = await import('@/modules/shares/service');
    const out = await withOrg({ orgId, userId: agentId }, (tx) => shareListings(tx, { orgId, userId: agentId }, { leadId: leadIds[20]!, listingIds, channel: 'whatsapp' }));
    expect(out.result).toMatchObject({ ok: false, reason: 'opted_out' });
  });

  it('broadcasts to 20 contacts and skips the opted-out one', async () => {
    const { withOrg } = await import('@/db/client');
    const { createBroadcast, processBroadcastBatch, broadcastStats } = await import('@/modules/broadcasts/service');
    const [tpl] = await owner`select * from message_templates where organisation_id = ${orgId} and name = 'new_listing_alert' and deleted_at is null`;
    if (!tpl) throw new Error('Seed templates first');
    const { messageTemplates } = await import('@/db/schema');
    const { eq } = await import('drizzle-orm');
    const b = await withOrg({ orgId, userId: agentId }, async (tx) => {
      const [t] = await tx.select().from(messageTemplates).where(eq(messageTemplates.id, tpl.id as string));
      return createBroadcast(tx, { orgId, userId: agentId }, { name: `Test ${stamp}`, channel: 'whatsapp', template: t!, audience: { kind: 'contacts', contactIds: contactIds.slice(1) }, audienceLabel: 'test', scheduledAt: null, throttlePerMinute: 60 });
    });
    broadcastIds.push(b.id);
    expect(b).toMatchObject({ total: 20, skipped: 1 });
    const r = await withOrg({ orgId }, (tx) => processBroadcastBatch(tx, b.id));
    expect(r).toMatchObject({ done: true, sent: 19 });
    const stats = await withOrg({ orgId }, (tx) => broadcastStats(tx, b.id));
    expect(stats).toMatchObject({ total: 20, sent: 19, optedOut: 1, queued: 0 });
    const [skip] = await owner`select skipped_reason from broadcast_recipients where broadcast_id = ${b.id} and contact_id = ${contactIds[20]!}`;
    expect(skip!.skipped_reason).toBe('opted_out');
    const [st] = await owner`select status from broadcasts where id = ${b.id}`;
    expect(st!.status).toBe('completed');
  });

  it('unsubscribes through a signed link and is skipped afterwards', async () => {
    const { unsubscribeToken } = await import('@/modules/outbound/signing');
    const { unsubscribeByToken } = await import('@/modules/outbound/unsubscribe');
    const token = unsubscribeToken({ orgId, contactId: contactIds[1]!, channel: 'whatsapp' });
    expect((await unsubscribeByToken(token)).ok).toBe(true);
    expect((await unsubscribeByToken(token + 'x')).ok).toBe(false);
    const { withOrg } = await import('@/db/client');
    const { loadFacts, eligibilityOf } = await import('@/modules/outbound/facts');
    const facts = await withOrg({ orgId }, (tx) => loadFacts(tx, 'whatsapp', [contactIds[1]!]));
    expect(eligibilityOf('whatsapp', 'marketing', facts.get(contactIds[1]!))).toEqual({ ok: false, reason: 'opted_out' });
  });
});
