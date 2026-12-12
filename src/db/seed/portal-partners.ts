// M13 lane B seed: tenant/buyer shortlists and the partner portal. All data is clearly fake:
//   - the demo channel partner (from the bookings seed) gets portal access, plus a fake co-broker firm on +91 90000 08902;
//   - 12 available listings are opened for co-broking (8 to the whole network, 4 to the demo partner only);
//   - the demo partner has registrations in each state (protected, expired, duplicate, booked) and a paid payout;
//   - tenants in their renewal window and booking applicants get a few shared listings, so their shortlist is not empty.
// Tenant, buyer and partner portal users are still created on first sign in (modules/portal/auth/otp.ts).
import { sql } from 'drizzle-orm';
import { pgArray } from '@/modules/outbound/sql';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;

const rows = <T>(r: unknown) => r as T[];

export async function seedPortalPartners(db: SeedDb, core: CoreSeedResult) {
  const orgId = core.orgId;
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  // 1. Partners: enable the demo channel partner, add a fake co-broker firm.
  await db.execute(sql`update partners set portal_enabled = true, status = 'active', onboarded_at = coalesce(onboarded_at, now()) where organisation_id = ${orgId} and deleted_at is null`);
  const [mgr] = rows<{ id: string }>(await db.execute(sql`
    select u.id from users u join roles r on r.id = u.role_id where u.organisation_id = ${orgId} and r.key = 'sales_manager' order by u.email limit 1`));
  await db.execute(sql`update partners set manager_user_id = ${mgr?.id ?? null} where organisation_id = ${orgId} and manager_user_id is null`);
  const [cbContact] = rows<{ id: string }>(await db.execute(sql`
    insert into contacts (organisation_id, full_name, first_name, company_name, primary_phone, whatsapp_phone, phone_normalized, primary_email, kind, roles)
    values (${orgId}, 'Demo Co-Broker Desk (demo)', 'Demo', 'Demo Co-Broker Desk (demo)', '+919000008902', '+919000008902', '9000008902', 'cobroker@example.com', 'company', '{partner,co_broker}')
    returning id`));
  await db.execute(sql`
    insert into partners (organisation_id, kind, contact_id, firm_name, rera_number, status, portal_enabled, onboarded_at, manager_user_id, notes)
    values (${orgId}, 'co_broker', ${cbContact!.id}, 'Demo Co-Broker Desk (demo)', 'A51800000000 (placeholder)', 'active', true, now(), ${mgr?.id ?? null}, 'Fake firm for the partner portal demo')`);
  const partnerRows = rows<{ id: string; kind: string; contact_id: string }>(await db.execute(sql`
    select id, kind::text as kind, contact_id from partners where organisation_id = ${orgId} and deleted_at is null order by kind desc, created_at`));
  const demo = partnerRows.find((p) => p.kind === 'channel_partner') ?? partnerRows[0]!;

  // 2. Co-broke listings.
  const avail = rows<{ id: string }>(await db.execute(sql`
    select id from listings where organisation_id = ${orgId} and deleted_at is null and status = 'available' order by code limit 12`));
  for (const [i, l] of avail.entries()) {
    const own = i >= 8;
    await db.execute(sql`
      insert into partner_listing_shares (organisation_id, listing_id, partner_id, visibility, split_percent, hide_owner_details)
      values (${orgId}, ${l.id}, ${own ? demo.id : null}, ${own ? 'selected_partners' : 'network'}, ${own ? 50 : 40}, true)`);
  }

  // 3. Registrations for the demo partner, one per state, on fake clients.
  const clients = rows<{ contact_id: string; lead_id: string }>(await db.execute(sql`
    select l.contact_id, l.id as lead_id from leads l
    where l.organisation_id = ${orgId} and l.deleted_at is null and l.status in ('new', 'open') and l.channel_partner_id is null and l.co_broker_partner_id is null
    order by l.code desc limit 4`));
  const [proj] = rows<{ id: string }>(await db.execute(sql`select id from projects where organisation_id = ${orgId} and deleted_at is null order by name limit 1`));
  const plan: { outcome: string; days: number | null; note: string | null }[] = [
    { outcome: 'accepted', days: 41, note: 'Looking for 2 BHK, ready possession' },
    { outcome: 'accepted', days: 12, note: null },
    { outcome: 'accepted', days: -3, note: 'Protection ran out' },
    { outcome: 'duplicate', days: null, note: 'Another partner registered this client first' },
  ];
  for (const [i, c] of clients.entries()) {
    const p = plan[i]!;
    await db.execute(sql`
      insert into partner_registrations (organisation_id, partner_id, lead_id, contact_id, project_id, outcome, protection_until, decided_at, note, created_at)
      values (${orgId}, ${demo.id}, ${p.outcome === 'duplicate' ? null : c.lead_id}, ${c.contact_id}, ${proj?.id ?? null}, ${p.outcome},
        ${p.days === null ? null : sql`now() + make_interval(days => ${p.days})`}, now(), ${p.note}, now() - make_interval(days => ${(i + 1) * 9}))`);
    if (p.outcome === 'accepted' && (p.days ?? 0) > 0) await db.execute(sql`update leads set channel_partner_id = ${demo.id} where id = ${c.lead_id}`);
  }
  // Bookings that came through the demo partner count as converted registrations.
  await db.execute(sql`
    insert into partner_registrations (organisation_id, partner_id, lead_id, contact_id, project_id, outcome, protection_until, decided_at, note, created_at)
    select b.organisation_id, b.channel_partner_id, b.lead_id, l.contact_id, b.project_id, 'converted', null, b.confirmed_at, 'Booked', b.created_at - interval '20 days'
    from bookings b join leads l on l.id = b.lead_id
    where b.organisation_id = ${orgId} and b.channel_partner_id is not null and b.deleted_at is null and b.status <> 'cancelled'`);

  // 4. A paid payout for partner commissions that are already paid; due ones stay unpaid.
  const paid = rows<{ id: string; partner_id: string; amount_paise: string; tds_paise: string }>(await db.execute(sql`
    select id, partner_id, amount_paise, tds_paise from commissions
    where organisation_id = ${orgId} and partner_id is not null and status in ('paid', 'settled') and payout_id is null and deleted_at is null`));
  let payouts = 0;
  for (const pid of new Set(paid.map((c) => c.partner_id))) {
    const mine = paid.filter((c) => c.partner_id === pid);
    const amount = mine.reduce((s, c) => s + Number(c.amount_paise), 0);
    const tds = mine.reduce((s, c) => s + Number(c.tds_paise), 0);
    const [po] = rows<{ id: string }>(await db.execute(sql`
      insert into payouts (organisation_id, partner_id, amount_paise, tds_paise, status, paid_at, reference)
      values (${orgId}, ${pid}, ${amount}, ${tds}, 'paid', now() - interval '6 days', 'DEMO-UTR-0001') returning id`));
    await db.execute(sql`update commissions set payout_id = ${po!.id} where id = any(${pgArray(mine.map((c) => c.id))}::uuid[])`);
    payouts++;
  }

  // 5. Shortlists: tenants in their renewal window and booking applicants get 3 shared listings each.
  const people = rows<{ contact_id: string; lead_id: string | null }>(await db.execute(sql`
    select distinct on (x.contact_id) x.contact_id, (select id from leads where contact_id = x.contact_id and deleted_at is null order by created_at desc limit 1) as lead_id
    from (
      select lp.contact_id from lease_parties lp join leases ls on ls.id = lp.lease_id
        where lp.organisation_id = ${orgId} and lp.role = 'licensee' and ls.renewal_status in ('due_90', 'due_60', 'due_30')
      union
      select ba.contact_id from booking_applicants ba where ba.organisation_id = ${orgId} and ba.deleted_at is null
    ) x`));
  const pubs = rows<{ id: string }>(await db.execute(sql`
    select id from listings where organisation_id = ${orgId} and deleted_at is null and is_published and status = 'available' order by code limit 30`));
  let links = 0;
  for (const [i, p] of people.entries()) {
    for (let k = 0; k < 3 && pubs.length; k++) {
      const l = pubs[(i * 3 + k) % pubs.length]!;
      const code = `PS${String(i).padStart(3, '0')}${k}${Math.random().toString(36).slice(2, 8)}`;
      await db.execute(sql`
        insert into tracked_links (organisation_id, code, target_url, listing_id, lead_id, contact_id, channel, open_count, created_at)
        values (${orgId}, ${code}, ${`${base}/s/${code}`}, ${l.id}, ${p.lead_id}, ${p.contact_id}, 'whatsapp', ${k === 0 ? 1 : 0}, now() - make_interval(days => ${k * 2 + 1}))`);
      links++;
    }
  }

  return { partners: partnerRows.length, coBrokeListings: avail.length, registrations: clients.length, payouts, shortlistLinks: links };
}
