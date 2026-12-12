// M13 lane A against the demo database (RLS on, as app_user): phone OTP sign in with rate limits and single use
// codes, owner portal reads limited to the owner's own listings with prospects masked, and the weekly WhatsApp
// report sent once per week. Removes its own rows afterwards.
import { and, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { ownerDb } from '@/db/client';
import * as s from '@/db/schema';
import { resetRateLimits } from '@/lib/rate-limit';
import type { PortalSession } from '@/modules/portal/auth';
import { requestPortalOtp, verifyPortalOtp } from '@/modules/portal/auth/otp';
import { getOwnerHome, getOwnerLeases, getOwnerListing } from '@/modules/portal/owner/queries';
import { ownerWeeklyReports, REPORT_KIND } from '@/modules/portal/owner/weekly';

const run = process.env.DATABASE_URL && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('owner portal in the database', () => {
  let orgId = '';
  let owner: { contactId: string; phone: string; name: string } = { contactId: '', phone: '', name: '' };
  let otherCode = '';
  const started = new Date().toISOString();

  const session = (): PortalSession => ({
    portalUserId: '00000000-0000-0000-0000-000000000000', orgId, orgName: 'Pranjal Properties', kind: 'owner', contactId: owner.contactId, partnerId: null,
    phone: owner.phone, name: owner.name, firstName: owner.name.split(' ')[0]!, otherKinds: [],
  });

  beforeAll(async () => {
    const db = ownerDb();
    const [org] = await db.select({ id: s.organisations.id }).from(s.organisations).where(eq(s.organisations.slug, 'pranjal-properties'));
    orgId = org!.id;
    // The owner with the most listings that also lets one out.
    const [o] = (await db.execute(sql`
      select c.id, c.primary_phone, c.full_name from property_owners po join contacts c on c.id = po.contact_id
      join listings l on l.property_id = po.property_id and l.deleted_at is null
      where po.organisation_id = ${orgId} and c.primary_phone is not null and not c.do_not_contact
        and exists (select 1 from lease_parties lp where lp.contact_id = c.id and lp.role = 'licensor')
      group by c.id order by count(*) desc, c.primary_phone limit 1`)) as unknown as { id: string; primary_phone: string; full_name: string }[];
    owner = { contactId: o!.id, phone: o!.primary_phone, name: o!.full_name };
    const [other] = (await db.execute(sql`
      select l.code from listings l where l.organisation_id = ${orgId} and l.deleted_at is null
        and l.property_id not in (select property_id from property_owners where contact_id = ${owner.contactId})
        and l.property_id not in (select property_id from mandates where owner_contact_id = ${owner.contactId})
      limit 1`)) as unknown as { code: string }[];
    otherCode = other!.code;
    await resetRateLimits();
  });

  afterAll(async () => {
    const db = ownerDb();
    await db.delete(s.otpChallenges).where(and(eq(s.otpChallenges.organisationId, orgId), eq(s.otpChallenges.purpose, 'portal_login'), sql`${s.otpChallenges.createdAt} >= ${started}::timestamptz`));
    const acts = await db
      .select({ id: s.activities.id, refId: s.activities.refId })
      .from(s.activities)
      .where(and(eq(s.activities.contactId, owner.contactId), sql`${s.activities.meta}->>'kind' = ${REPORT_KIND}`, sql`${s.activities.createdAt} >= ${started}::timestamptz`));
    if (acts.length) {
      await db.delete(s.activities).where(inArray(s.activities.id, acts.map((a) => a.id)));
      const msgIds = acts.map((a) => a.refId).filter((x): x is string => !!x);
      if (msgIds.length) await db.delete(s.messages).where(inArray(s.messages.id, msgIds));
    }
    await resetRateLimits();
  });

  it('signs in with a one time code, once, and rate limits the phone', async () => {
    const first = await requestPortalOtp(orgId, owner.phone, '127.0.0.21');
    expect(first.ok).toBe(true);
    const code = first.ok ? first.devCode! : '';
    expect(code).toMatch(/^\d{6}$/);
    const wrong = await verifyPortalOtp(orgId, owner.phone, code === '000000' ? '111111' : '000000');
    expect(wrong.ok).toBe(false);
    const ok = await verifyPortalOtp(orgId, owner.phone, code);
    expect(ok.ok && ok.choices.some((c) => c.kind === 'owner')).toBe(true);
    // Single use.
    expect((await verifyPortalOtp(orgId, owner.phone, code)).ok).toBe(false);
    // Two more codes are allowed in 10 minutes, the fourth is refused.
    expect((await requestPortalOtp(orgId, owner.phone, '127.0.0.21')).ok).toBe(true);
    expect((await requestPortalOtp(orgId, owner.phone, '127.0.0.21')).ok).toBe(true);
    const limited = await requestPortalOtp(orgId, owner.phone, '127.0.0.21');
    expect(limited.ok).toBe(false);
  });

  it('answers an unknown number the same way and sends nothing', async () => {
    const r = await requestPortalOtp(orgId, '+91 90000 99991', '127.0.0.22');
    expect(r).toEqual({ ok: true });
    const rows = await ownerDb().select().from(s.otpChallenges).where(and(eq(s.otpChallenges.phone, '+919000099991'), eq(s.otpChallenges.purpose, 'portal_login')));
    expect(rows).toHaveLength(0);
    expect((await requestPortalOtp(orgId, '12345', '127.0.0.22')).ok).toBe(false);
  });

  it('shows only the owner\'s listings, with prospects masked', async () => {
    const home = await getOwnerHome(session());
    expect(home.listings.length).toBeGreaterThan(0);
    expect(home.leases).toBeGreaterThan(0);
    expect(await getOwnerListing(session(), otherCode)).toBeNull();
    const withEnquiries = home.listings.find((l) => l.enquiries > 0) ?? home.listings[0]!;
    const d = await getOwnerListing(session(), withEnquiries.code);
    expect(d?.listing.code).toBe(withEnquiries.code);
    const dump = JSON.stringify(d);
    expect(dump).not.toMatch(/\+91\d{10}/);
    for (const e of d!.enquiries) expect(e.who).toMatch(/^(\S+ [A-Z]\.|\S+|A client)$/);
  });

  it('shows the lease with a balanced deposit statement', async () => {
    const leases = await getOwnerLeases(session());
    expect(leases.length).toBeGreaterThan(0);
    const l = leases[0]!;
    expect(l.deposit.agreedPaise).toBe(l.depositPaise);
    expect(l.deposit.receivedPaise).toBeGreaterThanOrEqual(0);
    expect(l.schedule.length).toBeGreaterThan(0);
  });

  it('sends the weekly WhatsApp report once a week', async () => {
    const now = new Date();
    const first = await ownerWeeklyReports(now, { orgId, contactIds: [owner.contactId] });
    const skipped = first.skipped.find((x) => x.contactId === owner.contactId);
    if (skipped) {
      console.info('[portal-db] weekly report skipped:', skipped.reason);
      // Opted out of WhatsApp in the seed: then nothing may be sent.
      expect(first.sent).toBe(0);
      return;
    }
    expect(first.sent).toBe(1);
    const [act] = await ownerDb()
      .select({ refId: s.activities.refId, meta: s.activities.meta })
      .from(s.activities)
      .where(and(eq(s.activities.contactId, owner.contactId), sql`${s.activities.meta}->>'kind' = ${REPORT_KIND}`))
      .orderBy(sql`${s.activities.createdAt} desc`)
      .limit(1);
    expect((act!.meta as { week: string }).week).toBe(first.week);
    const [msg] = await ownerDb().select({ body: s.messages.body, channel: s.messages.channel }).from(s.messages).where(eq(s.messages.id, act!.refId!));
    expect(msg!.channel).toBe('whatsapp');
    expect(msg!.body).toContain('/portal/owner');
    expect(msg!.body).not.toMatch(/[–—]/);
    const again = await ownerWeeklyReports(now, { orgId, contactIds: [owner.contactId] });
    expect(again.sent).toBe(0);
    expect(again.already).toBe(1);
  });
});
