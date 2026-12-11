// captureLead() against the demo database (RLS on, as app_user): a new lead, then a re-engaged one for
// the same phone, with consent, UTM touches, enquiries and timeline rows. Uses fake +91 90000 8XXXX
// numbers and removes its own rows afterwards (contacts are soft-deleted).
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/realtime/server', () => ({ publish: vi.fn(async () => {}), toastUser: vi.fn(async () => {}), topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}` } }));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));

import { ownerDb } from '@/db/client';
import * as s from '@/db/schema';
import { captureLead } from '@/modules/leads/capture';
import { enqueueMatchRecompute } from '@/modules/matching/jobs';

const run = process.env.DATABASE_URL && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('captureLead in the database', () => {
  const phone = `+91 90000 8${String(Date.now()).slice(-4)}`;
  let orgId = '';
  let listingId = '';
  let listingCode = '';
  const leadIds: string[] = [];
  const contactIds: string[] = [];

  beforeAll(async () => {
    const db = ownerDb();
    const [org] = await db.select({ id: s.organisations.id }).from(s.organisations).where(eq(s.organisations.slug, 'pranjal-properties'));
    orgId = org!.id;
    const [l] = await db
      .select({ id: s.listings.id, code: s.listings.code })
      .from(s.listings)
      .where(and(eq(s.listings.organisationId, orgId), eq(s.listings.listingType, 'rent'), eq(s.listings.status, 'available')))
      .limit(1);
    listingId = l!.id;
    listingCode = l!.code;
  });

  afterAll(async () => {
    // contact_consents is append-only (DPDP audit trail), so test contacts are soft-deleted, not removed.
    const db = ownerDb();
    if (leadIds.length) {
      const ids = sql.join(leadIds.map((id) => sql`${id}::uuid`), sql`, `);
      await db.execute(sql`delete from activities where lead_id in (${ids})`);
      await db.execute(sql`delete from utm_touches where lead_id in (${ids})`);
      await db.execute(sql`delete from lead_enquiries where lead_id in (${ids})`);
      await db.execute(sql`delete from leads where id in (${ids})`);
    }
    if (contactIds.length) {
      const ids = sql.join(contactIds.map((id) => sql`${id}::uuid`), sql`, `);
      await db.execute(sql`update contacts set deleted_at = now(), primary_email = null where id in (${ids})`);
    }
    if (listingId) await db.execute(sql`update listings set enquiry_count = greatest(enquiry_count - 2, 0) where id = ${listingId}`);
  });

  it('creates a website lead with inferred requirement, consent, touches and an activity, in under 300 ms', async () => {
    // Warm the connection pool so timing measures the capture, not the first connect.
    await captureLead({ orgId, source: 'website', kind: 'enquiry', name: 'Warm Up', phone: `+91 90000 8${String(Date.now() + 1).slice(-4)}`, consent: { purposes: ['data_processing'] } })
      .then((r) => {
        leadIds.push(r.leadId);
        contactIds.push(r.contactId);
      });
    const t0 = performance.now();
    const r = await captureLead({
      orgId,
      source: 'website',
      sourceDetail: `listing:${listingCode}`,
      kind: 'enquiry',
      listingId,
      name: 'Test Visitor',
      phone,
      email: `visitor.s2.${Date.now()}@example.com`,
      message: 'Is it still available?',
      firstTouch: { utmSource: 'google', utmMedium: 'cpc', utmCampaign: 'test' },
      lastTouch: { utmSource: 'google', utmCampaign: 'test' },
      consent: { purposes: ['data_processing', 'transactional', 'marketing'], text: 'test consent' },
    });
    const ms = performance.now() - t0;
    leadIds.push(r.leadId);
    contactIds.push(r.contactId);
    expect(r.isNew).toBe(true);
    expect(r.reEngaged).toBe(false);
    expect(r.leadCode).toMatch(/^L-\d+$/);
    expect(ms).toBeLessThan(300);

    const db = ownerDb();
    const [lead] = await db.select().from(s.leads).where(eq(s.leads.id, r.leadId));
    expect(lead!.intent).toBe('rent');
    expect(lead!.rentMaxPaise).toBeGreaterThan(0);
    expect(lead!.ownerUserId).toBeTruthy();
    const [src] = await db.select({ key: s.leadSources.key }).from(s.leadSources).where(eq(s.leadSources.id, lead!.sourceId!));
    expect(src!.key).toBe('website');
    const touches = await db.select().from(s.utmTouches).where(eq(s.utmTouches.leadId, r.leadId));
    expect(touches.map((t) => t.utmCampaign)).toContain('test');
    const consents = await db.select().from(s.contactConsents).where(eq(s.contactConsents.contactId, r.contactId));
    expect(consents.map((c) => c.purpose).sort()).toEqual(['data_processing', 'marketing', 'transactional']);
    const acts = await db.execute<{ n: number }>(sql`select count(*)::int as n from activities where lead_id = ${r.leadId}`);
    expect(Number(acts[0]!.n)).toBeGreaterThanOrEqual(1);
    expect(enqueueMatchRecompute).toHaveBeenCalledWith('requirement', r.leadId, orgId);
  });

  it('re-engages the open lead for the same phone instead of creating a duplicate', async () => {
    const r = await captureLead({
      orgId,
      source: 'website',
      kind: 'visit_request',
      listingId,
      name: 'Test Visitor',
      phone: phone.replace('+91 ', '0'),
      visitSlot: { date: '2030-01-02', slot: 'evening' },
      consent: { purposes: ['data_processing'] },
    });
    expect(r.isNew).toBe(false);
    expect(r.reEngaged).toBe(true);
    expect(r.leadId).toBe(leadIds[1]);
    expect(r.contactId).toBe(contactIds[1]);
    const [lead] = await ownerDb().select({ n: s.leads.reEngagedCount }).from(s.leads).where(eq(s.leads.id, r.leadId));
    expect(lead!.n).toBe(1);
  });
});
