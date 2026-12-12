// Walk-ins against the demo database (RLS on, as app_user): kiosk pairing and token auth, then a full check-in
// (capture, routing, matches, visitor log, mock WhatsApp thank-you), its idempotent replay and a re-visit.
// Uses fake +91 90000 7XXXX numbers and removes its own rows afterwards.
import { and, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const toastUser = vi.fn<(...a: unknown[]) => Promise<void>>(async () => {});
vi.mock('@/lib/realtime/server', () => ({
  publish: vi.fn(async () => {}),
  toastUser: (...a: unknown[]) => toastUser(...a),
  topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}` },
}));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));

import { ownerDb, withOrg } from '@/db/client';
import * as s from '@/db/schema';
import { authenticateKioskToken, createDevice, issuePairingCode, pairDevice } from '@/modules/walkins/kiosk-auth';
import { lookupVisitor, todayLog } from '@/modules/walkins/queries';
import { submitWalkIn } from '@/modules/walkins/submit';

const run = process.env.DATABASE_URL && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('walk-ins in the database', () => {
  let orgId = '';
  let directorId = '';
  let branchId = '';
  let lokhandwala = '';
  const keyIds: string[] = [];
  const leadIds: string[] = [];
  const contactIds: string[] = [];
  // Ends in 9: the mock WhatsApp marks it read and never sends a sample reply back.
  const phone = `+91 90000 7${String(Date.now()).slice(-3)}9`;

  beforeAll(async () => {
    const db = ownerDb();
    const [org] = await db.select({ id: s.organisations.id }).from(s.organisations).where(eq(s.organisations.slug, 'pranjal-properties'));
    orgId = org!.id;
    const [u] = await db.select({ id: s.users.id }).from(s.users).where(and(eq(s.users.organisationId, orgId), eq(s.users.email, 'meghna@example.com')));
    directorId = u!.id;
    const [b] = await db.select({ id: s.branches.id }).from(s.branches).where(eq(s.branches.organisationId, orgId)).limit(1);
    branchId = b!.id;
    const [mm] = await db.select({ id: s.microMarkets.id }).from(s.microMarkets).where(and(eq(s.microMarkets.organisationId, orgId), eq(s.microMarkets.slug, 'lokhandwala')));
    lokhandwala = mm!.id;
  });

  afterAll(async () => {
    const db = ownerDb();
    if (keyIds.length) {
      await db.delete(s.otpChallenges).where(inArray(s.otpChallenges.phone, keyIds.map((k) => `pair:${k}`)));
      await db.delete(s.apiKeys).where(inArray(s.apiKeys.id, keyIds));
    }
    if (leadIds.length) {
      const ids = sql.join(leadIds.map((id) => sql`${id}::uuid`), sql`, `);
      await db.execute(sql`delete from walk_ins where lead_id in (${ids})`);
      await db.execute(sql`delete from messages where lead_id in (${ids})`);
      await db.execute(sql`delete from tracked_links where lead_id in (${ids})`);
      await db.execute(sql`delete from conversations where lead_id in (${ids})`);
      await db.execute(sql`delete from matches where lead_id in (${ids})`);
      await db.execute(sql`delete from activities where lead_id in (${ids})`);
      await db.execute(sql`delete from assignment_log where lead_id in (${ids})`);
      await db.execute(sql`delete from utm_touches where lead_id in (${ids})`);
      await db.execute(sql`delete from lead_enquiries where lead_id in (${ids})`);
      await db.execute(sql`delete from leads where id in (${ids})`);
    }
    if (contactIds.length) {
      const ids = sql.join(contactIds.map((id) => sql`${id}::uuid`), sql`, `);
      await db.execute(sql`delete from messages where contact_id in (${ids})`);
      await db.execute(sql`delete from conversations where contact_id in (${ids})`);
      await db.execute(sql`update contacts set deleted_at = now(), primary_email = null where id in (${ids})`);
    }
  });

  it('pairs a kiosk once, authenticates its token, and stops it when re-paired or revoked', async () => {
    const d = await withOrg({ orgId, userId: directorId }, (tx) => createDevice(tx, orgId, directorId, { name: 'Test kiosk', branchId }));
    keyIds.push(d.id);
    expect(await pairDevice('ZZZZ-ZZZZ')).toMatchObject({ ok: false });
    const first = await pairDevice(d.code.toLowerCase());
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.principal).toMatchObject({ keyId: d.id, orgId, branchId });
    expect(await pairDevice(d.code)).toMatchObject({ ok: false }); // single use
    expect(await authenticateKioskToken(first.token)).toMatchObject({ keyId: d.id, orgId, branchId });
    expect(await authenticateKioskToken(first.token.replace(/.$/, first.token.endsWith('a') ? 'b' : 'a'))).toBeNull();

    // Re-pairing rotates the secret: the old tablet is locked out.
    const p2 = await withOrg({ orgId, userId: directorId }, (tx) => issuePairingCode(tx, orgId, d.id));
    const second = await pairDevice(p2.code);
    expect(second.ok).toBe(true);
    expect(await authenticateKioskToken(first.token)).toBeNull();
    if (second.ok) {
      await ownerDb().update(s.apiKeys).set({ revokedAt: new Date() }).where(eq(s.apiKeys.id, d.id));
      expect(await authenticateKioskToken(second.token)).toBeNull();
    }
  });

  it('checks in a visitor end to end in under 5 s: lead, agent, matches, visitor log, WhatsApp, toast', async () => {
    const clientId = crypto.randomUUID();
    const r = await submitWalkIn(
      { orgId, mode: 'kiosk', branchId, actor: { type: 'kiosk', keyId: crypto.randomUUID() } },
      { clientId, name: 'Kiosk Testvisitor', phone, chips: { intent: 'rent', bhk: ['2'], budget: 'r2', areas: [lokhandwala] }, consent: true, marketing: true },
    );
    leadIds.push(r.leadId);
    const [lead] = await ownerDb().select({ contactId: s.leads.contactId, bhkMin: s.leads.bhkMin, rentMax: s.leads.rentMaxPaise, mm: s.leads.microMarketIds, temp: s.leads.temperature }).from(s.leads).where(eq(s.leads.id, r.leadId));
    contactIds.push(lead!.contactId);

    console.info(`[walkins] check-in timings: capture ${r.ms.capture} ms, total ${r.ms.total} ms, ${r.matches.length} matches`);
    expect(r.ms.total).toBeLessThan(5000);
    expect(r.isNew).toBe(true);
    expect(r.label).toBe('2 BHK rent Lokhandwala');
    expect(r.revisit.isRevisit).toBe(false);
    expect(lead).toMatchObject({ bhkMin: 2, rentMax: 100_000 * 100, temp: 'hot' });
    expect(lead!.mm).toContain(lokhandwala);
    expect(r.matches.length).toBeLessThanOrEqual(3);
    expect(r.whatsappSent).toBe(true);

    const [w] = await ownerDb().select().from(s.walkIns).where(eq(s.walkIns.leadId, r.leadId));
    expect(w).toMatchObject({ mode: 'kiosk', branchId, consentGiven: true, phone: `+91${phone.replace(/\D/g, '').slice(-10)}` });
    expect(w!.whatsappSentAt).not.toBeNull();
    const msgs = await ownerDb().select({ body: s.messages.body, provider: s.messages.provider, status: s.messages.status }).from(s.messages).where(and(eq(s.messages.leadId, r.leadId), eq(s.messages.direction, 'outbound')));
    expect(msgs).toHaveLength(1);
    expect(msgs[0]!.provider).toBe('mock');
    expect(msgs[0]!.status).not.toBe('failed');
    if (r.matches.length && r.agent) {
      // Tracked share: one short link per listing, sent as the agent.
      const links = await ownerDb().select({ listingId: s.trackedLinks.listingId, sharedBy: s.trackedLinks.sharedBy }).from(s.trackedLinks).where(eq(s.trackedLinks.leadId, r.leadId));
      expect(links).toHaveLength(r.matches.length);
      expect(links.every((l) => l.sharedBy === r.agent!.id)).toBe(true);
      expect(msgs[0]!.body).toContain('/s/');
    } else {
      expect(msgs[0]!.body).toContain('thank you for visiting');
    }
    const consents = await ownerDb().select({ purpose: s.contactConsents.purpose, source: s.contactConsents.source }).from(s.contactConsents).where(eq(s.contactConsents.contactId, lead!.contactId));
    expect(consents.map((c) => c.purpose).sort()).toEqual(['data_processing', 'marketing', 'transactional', 'whatsapp']);
    expect(consents.every((c) => c.source === 'walk_in:kiosk')).toBe(true);
    if (r.agent) expect(toastUser).toHaveBeenCalledWith(r.agent.id, expect.objectContaining({ title: 'Walk-in at front desk', description: 'Kiosk Testvisitor, 2 BHK rent Lokhandwala' }));

    // The offline queue may send the same check-in twice: same walk-in, no second message.
    const again = await submitWalkIn({ orgId, mode: 'kiosk', branchId, actor: { type: 'public' } }, { clientId, name: 'Kiosk Testvisitor', phone, chips: { intent: 'rent' }, consent: true });
    expect(again).toMatchObject({ duplicate: true, walkInId: r.walkInId, leadId: r.leadId });
    expect(await ownerDb().select({ id: s.walkIns.id }).from(s.walkIns).where(eq(s.walkIns.leadId, r.leadId))).toHaveLength(1);

    // Front desk log and the re-visit lookup see it.
    const log = await withOrg({ orgId, userId: directorId }, (tx) => todayLog(tx, { scope: 'all', userId: directorId, branchId: null }));
    expect(log.find((x) => x.id === r.walkInId)).toMatchObject({ status: 'waiting', label: '2 BHK rent Lokhandwala', whatsappSent: true });
    const seen = await withOrg({ orgId, userId: directorId }, (tx) => lookupVisitor(tx, phone));
    expect(seen).toMatchObject({ previousVisits: 1, name: 'Kiosk Testvisitor' });
  });

  it('a second visit on another day is a re-visit on the same lead', async () => {
    await ownerDb().execute(sql`update walk_ins set checked_in_at = now() - interval '3 days' where lead_id = ${leadIds[0]!}::uuid`);
    const r = await submitWalkIn(
      { orgId, mode: 'front_desk', branchId, actor: { type: 'user', userId: directorId } },
      { clientId: crypto.randomUUID(), name: 'Kiosk Testvisitor', phone, chips: { intent: 'rent', bhk: ['3'] }, consent: true },
    );
    expect(r.leadId).toBe(leadIds[0]);
    expect(r.isNew).toBe(false);
    expect(r.revisit).toMatchObject({ isRevisit: true, previousVisits: 1 });
  });
});
