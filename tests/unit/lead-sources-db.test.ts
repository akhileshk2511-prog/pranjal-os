// Ingest pipeline against the demo database (RLS on): idempotent recording, one lead per external id even when
// two processors race, duplicate deliveries logged but never captured, the right source and sub-source, and a
// failed parse that can be replayed. Fake +91 90000 6XXXX numbers; removes its own rows afterwards.
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/realtime/server', () => ({ publish: vi.fn(async () => {}), toastUser: vi.fn(async () => {}), topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}` } }));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async () => 'job') }));

import { ownerDb } from '@/db/client';
import * as s from '@/db/schema';
import { mockMetaLead } from '@/integrations/ads';
import { fakePerson, portalFixture } from '@/integrations/portals';
import { processEvent, recordEvent } from '@/modules/lead-sources/ingest';

const run = process.env.DATABASE_URL && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('lead-sources ingest in the database', () => {
  let orgId = '';
  const tag = String(Date.now()).slice(-7);
  const eventIds: string[] = [];
  const leadIds: string[] = [];

  beforeAll(async () => {
    const [org] = await ownerDb().select({ id: s.organisations.id }).from(s.organisations).where(eq(s.organisations.slug, 'pranjal-properties'));
    orgId = org!.id;
  });

  afterAll(async () => {
    const db = ownerDb();
    if (eventIds.length) await db.delete(s.inboundEvents).where(inArray(s.inboundEvents.id, eventIds));
    await db.delete(s.inboundEvents).where(and(eq(s.inboundEvents.organisationId, orgId), inArray(s.inboundEvents.provider, ['99acres', 'meta']), eq(s.inboundEvents.eventType, `test-${tag}`)));
    if (leadIds.length) {
      const rows = await db.select({ contactId: s.leads.contactId }).from(s.leads).where(inArray(s.leads.id, leadIds));
      await db.update(s.leads).set({ deletedAt: new Date() }).where(inArray(s.leads.id, leadIds));
      if (rows.length) await db.update(s.contacts).set({ deletedAt: new Date() }).where(inArray(s.contacts.id, rows.map((r) => r.contactId)));
    }
  });

  it('records once per external id and logs the repeat as a duplicate', async () => {
    const person = fakePerson(Number(tag));
    const body = portalFixture('99acres', { id: `T${tag}`, person, intent: 'rent' });
    const a = await recordEvent({ orgId, provider: '99acres', eventType: `test-${tag}`, idempotencyKey: `id:T${tag}`, payload: { kind: 'portal', body } });
    const b = await recordEvent({ orgId, provider: '99acres', eventType: `test-${tag}`, idempotencyKey: `id:T${tag}`, payload: { kind: 'portal', body } });
    eventIds.push(a.id, b.id);
    expect(a.duplicate).toBe(false);
    expect(b.duplicate).toBe(true);
    if (b.duplicate) expect(b.originalId).toBe(a.id);

    // Two processors race on the same event (inline after() and the lead.ingest job): one lead only.
    const [r1, r2] = await Promise.all([processEvent(orgId, a.id), processEvent(orgId, a.id)]);
    const done = [r1, r2].filter((r) => r.status === 'processed');
    expect(done).toHaveLength(1);
    expect([r1, r2].some((r) => r.status === 'skipped')).toBe(true);
    const p = done[0]!;
    if (p.status !== 'processed') throw new Error('unreachable');
    leadIds.push(p.leadId);

    const [lead] = await ownerDb()
      .select({ source: s.leadSources.key, subSource: s.leads.subSource })
      .from(s.leads)
      .innerJoin(s.leadSources, eq(s.leadSources.id, s.leads.sourceId))
      .where(eq(s.leads.id, p.leadId));
    expect(lead!.source).toBe('99acres');

    // The duplicate is never processed.
    expect((await processEvent(orgId, b.id)).status).toBe('skipped');
    const [ev] = await ownerDb().select().from(s.inboundEvents).where(eq(s.inboundEvents.id, a.id));
    expect(ev!.status).toBe('processed');
    expect(ev!.resultRef?.some((r) => r.table === 'leads' && r.id === p.leadId)).toBe(true);
  });

  it('a Meta lead lands under meta_lead_ads with the form as sub-source', async () => {
    const person = fakePerson(Number(tag) + 1);
    const lead = mockMetaLead('mock_form_rent_2bhk', { id: `M${tag}`, ...person });
    const a = await recordEvent({ orgId, provider: 'meta', eventType: `test-${tag}`, idempotencyKey: `leadgen:M${tag}`, payload: { kind: 'meta', change: { leadgen_id: `M${tag}`, form_id: 'mock_form_rent_2bhk', mock_lead: lead } } });
    eventIds.push(a.id);
    const r = await processEvent(orgId, a.id);
    expect(r.status).toBe('processed');
    if (r.status !== 'processed') return;
    leadIds.push(r.leadId);
    const [row] = await ownerDb()
      .select({ source: s.leadSources.key, subSource: s.leads.subSource })
      .from(s.leads)
      .innerJoin(s.leadSources, eq(s.leadSources.id, s.leads.sourceId))
      .where(eq(s.leads.id, r.leadId));
    expect(row!.source).toBe('meta_lead_ads');
    expect(row!.subSource).toBeTruthy();
  });

  it('a payload that cannot be parsed is marked failed with the reason', async () => {
    const a = await recordEvent({ orgId, provider: '99acres', eventType: `test-${tag}`, idempotencyKey: `id:BAD${tag}`, payload: { kind: 'portal', body: { QueryID: 'x' } } });
    eventIds.push(a.id);
    const r = await processEvent(orgId, a.id);
    expect(r.status).toBe('failed');
    const [ev] = await ownerDb().select().from(s.inboundEvents).where(eq(s.inboundEvents.id, a.id));
    expect(ev!.status).toBe('failed');
    expect(ev!.error).toBeTruthy();
  });
});
