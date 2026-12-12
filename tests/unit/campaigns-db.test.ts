// Campaign resolution and attribution against the demo database: tracking number, email and SMS keyword lookups
// (cross-org, owner connection), then captureLead with utm_campaign equal to the campaign code lands an attributed
// lead. Creates its own campaign with unique codes and fake +91 90000 7XXXX numbers, and removes its rows after.
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/realtime/server', () => ({ publish: vi.fn(async () => {}), toastUser: vi.fn(async () => {}), topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}` } }));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));

import { ownerDb, withOrg } from '@/db/client';
import * as s from '@/db/schema';
import { resolveCampaignByNumber, resolveCampaignByShortCode, resolveCampaignByTrackingEmail, resolveCampaignInTx } from '@/modules/campaigns/resolve';
import { captureLead } from '@/modules/leads/capture';

const run = process.env.DATABASE_URL && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('campaign resolution and attribution', () => {
  const stamp = String(Date.now()).slice(-6);
  const code = `test-cmp-${stamp}`;
  const endedCode = `test-ended-${stamp}`;
  const number = `+91 22 6999 ${stamp.slice(-4)}`;
  const email = `leads+${code}@inbound.local`;
  const keyword = `T${stamp}`;
  let orgId = '';
  let campaignId = '';
  let endedId = '';
  const leadIds: string[] = [];
  const contactIds: string[] = [];

  beforeAll(async () => {
    const db = ownerDb();
    const [org] = await db.select({ id: s.organisations.id }).from(s.organisations).where(eq(s.organisations.slug, 'pranjal-properties'));
    orgId = org!.id;
    const [c] = await db.insert(s.campaigns).values({ organisationId: orgId, name: `Test ${stamp}`, code, kind: 'brand', status: 'active' }).returning({ id: s.campaigns.id });
    campaignId = c!.id;
    const [e] = await db.insert(s.campaigns).values({ organisationId: orgId, name: `Ended ${stamp}`, code: endedCode, kind: 'brand', status: 'ended' }).returning({ id: s.campaigns.id });
    endedId = e!.id;
    await db.insert(s.trackingNumbers).values({ organisationId: orgId, campaignId, number, label: 'Test hoarding', forwardTo: 'rentals-queue' });
    await db.insert(s.trackingEmails).values({ organisationId: orgId, campaignId, address: email, parser: '99acres' });
    await db.insert(s.smsShortCodes).values({ organisationId: orgId, campaignId, shortCode: '56161', keyword });
  });

  afterAll(async () => {
    const db = ownerDb();
    if (leadIds.length) {
      const ids = sql.join(leadIds.map((id) => sql`${id}::uuid`), sql`, `);
      await db.execute(sql`delete from activities where lead_id in (${ids})`);
      await db.execute(sql`delete from utm_touches where lead_id in (${ids})`);
      await db.execute(sql`delete from lead_enquiries where lead_id in (${ids})`);
      await db.execute(sql`delete from assignment_log where lead_id in (${ids})`);
      await db.execute(sql`delete from stage_history where lead_id in (${ids})`);
      await db.execute(sql`delete from leads where id in (${ids})`);
    }
    if (contactIds.length) {
      const ids = sql.join(contactIds.map((id) => sql`${id}::uuid`), sql`, `);
      await db.execute(sql`update contacts set deleted_at = now(), primary_phone = null, phone_normalized = null where id in (${ids})`);
    }
    await db.execute(sql`delete from tracking_numbers where campaign_id = ${campaignId}::uuid`);
    await db.execute(sql`delete from tracking_emails where campaign_id = ${campaignId}::uuid`);
    await db.execute(sql`delete from sms_short_codes where campaign_id = ${campaignId}::uuid`);
    await db.execute(sql`delete from campaigns where id in (${campaignId}::uuid, ${endedId}::uuid)`);
  });

  it('resolves a tracking number in any format', async () => {
    const m = await resolveCampaignByNumber(`022 6999 ${stamp.slice(-4)}`);
    expect(m).toMatchObject({ orgId, campaignId, label: 'Test hoarding', forwardTo: 'rentals-queue' });
    expect(await resolveCampaignByNumber('+91 22 1111 0000')).toBeNull();
  });

  it('resolves a tracking email case-insensitively, with display name', async () => {
    const m = await resolveCampaignByTrackingEmail(`Portal <${email.toUpperCase()}>`);
    expect(m).toMatchObject({ orgId, campaignId, parser: '99acres' });
    expect(await resolveCampaignByTrackingEmail('leads+nope@inbound.local')).toBeNull();
  });

  it('resolves an SMS keyword from the message body', async () => {
    const m = await resolveCampaignByShortCode('56161', `${keyword.toLowerCase()} please call me`);
    expect(m).toMatchObject({ orgId, campaignId, keyword });
    expect(await resolveCampaignByShortCode('56161', 'UNKNOWNWORD')).toBeNull();
  });

  it('resolves utm_campaign to a live campaign but not an ended one', async () => {
    await withOrg({ orgId }, async (tx) => {
      expect(await resolveCampaignInTx(tx, { utmCampaign: code.toUpperCase() })).toBe(campaignId);
      expect(await resolveCampaignInTx(tx, { utmCampaign: endedCode })).toBeNull();
      expect(await resolveCampaignInTx(tx, { campaignId })).toBe(campaignId);
      expect(await resolveCampaignInTx(tx, {})).toBeNull();
    });
  });

  it('captureLead attributes the lead to the campaign from utm_campaign', async () => {
    const res = await captureLead({
      orgId,
      source: 'api',
      name: 'Campaign Test',
      phone: `+91 90000 7${stamp.slice(-4)}`,
      utm: { utmSource: 'facebook', utmMedium: 'paid_social', utmCampaign: code },
      consent: { purposes: ['data_processing'], text: 'Test consent' },
    });
    leadIds.push(res.leadId);
    contactIds.push(res.contactId);
    const [l] = await ownerDb().select({ campaignId: s.leads.campaignId }).from(s.leads).where(eq(s.leads.id, res.leadId));
    expect(l!.campaignId).toBe(campaignId);
  });
});
