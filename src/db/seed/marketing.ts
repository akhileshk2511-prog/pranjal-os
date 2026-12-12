// M11 lane B seed: UTM journeys, 120 days of ad spend, ads-matching consents, an ad audience, offline
// conversions, budget requests, NPS answers and referral codes. All data is fake demo data.
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import { buildGoogleOfflinePayload, buildMetaCapiPayload } from '@/integrations/ads/conversions';
import { normaliseEmail, toE164 } from '@/modules/audiences/hash';
import { channelOf } from '@/modules/attribution/models';
import { npsOf } from '@/modules/nps/score';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const q = async <T,>(db: SeedDb, s: ReturnType<typeof sql>): Promise<T[]> => (await db.execute(s)) as unknown as T[];

let state = 20261212;
const rnd = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
const tok = (n: number) => Array.from({ length: n }, () => 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'[Math.floor(rnd() * 54)]).join('');

const UTM: Record<string, { source: string; medium: string }> = {
  meta: { source: 'facebook', medium: 'paid_social' }, google: { source: 'google', medium: 'cpc' }, '99acres': { source: '99acres', medium: 'portal' },
  magicbricks: { source: 'magicbricks', medium: 'portal' }, housing: { source: 'housing', medium: 'portal' }, nobroker: { source: 'nobroker', medium: 'portal' },
  website: { source: 'google', medium: 'organic' }, referral: { source: 'referral', medium: 'referral' },
};

export async function seedMarketing(db: SeedDb, core: CoreSeedResult) {
  const orgId = core.orgId;
  const director = core.userIds.meghna!;
  const manager = core.userIds.manager!;
  state = 20261212;

  const campaigns = await q<{ id: string; code: string; name: string }>(db, sql`select id, code, name from campaigns where organisation_id = ${orgId} and deleted_at is null and code not like 'e2e-%'`);
  const byRe = (re: RegExp) => campaigns.filter((c) => re.test(c.name));
  const metaCamps = byRe(/meta|instagram|facebook/i);
  const googleCamps = byRe(/google/i);
  const portalCamp = campaigns.find((c) => /portal/i.test(c.name)) ?? null;
  const hoardingCamp = campaigns.find((c) => /hoarding/i.test(c.name)) ?? null;
  const printCamp = campaigns.find((c) => /open house/i.test(c.name)) ?? null;

  // 1. UTM journeys for leads that have none yet.
  const leads = await q<{ id: string; contactId: string; created: string; source: string | null; campaignCode: string | null }>(db, sql`
    select l.id, l.contact_id as "contactId", l.created_at as created, s.name as source, c.code as "campaignCode"
    from leads l left join lead_sources s on s.id = l.source_id left join campaigns c on c.id = l.campaign_id
    where l.organisation_id = ${orgId} and l.deleted_at is null and not exists (select 1 from utm_touches t where t.lead_id = l.id)`);
  const touches: string[] = [];
  const touchVals: ReturnType<typeof sql>[] = [];
  for (const l of leads) {
    const ch = channelOf({ sourceName: l.source });
    const utm = UTM[ch];
    if (!utm) continue;
    const at = new Date(l.created);
    const camp = l.campaignCode ?? (ch === 'meta' ? pick(metaCamps)?.code : ch === 'google' ? pick(googleCamps)?.code : ['99acres', 'magicbricks'].includes(ch) ? portalCamp?.code : null) ?? null;
    const mk = (kind: 'first' | 'last' | 'other', source: string, medium: string, campaign: string | null, when: Date, click: { fbclid?: string; gclid?: string }) =>
      touchVals.push(sql`(${orgId}, ${l.id}, ${l.contactId}, ${kind}, ${source}, ${medium}, ${campaign}, ${click.fbclid ?? null}, ${click.gclid ?? null}, ${'/'}, ${when.toISOString()})`);
    // About a third of journeys start somewhere else before the converting touch.
    if (rnd() < 0.35) {
      const prior = pick(['google_organic', 'meta', 'google', '99acres'] as const);
      const p = prior === 'google_organic' ? UTM.website! : UTM[prior]!;
      const pc = prior === 'meta' ? pick(metaCamps)?.code ?? null : prior === 'google' ? pick(googleCamps)?.code ?? null : null;
      mk('first', p.source, p.medium, pc, new Date(at.getTime() - (2 + Math.floor(rnd() * 20)) * 86_400_000), prior === 'meta' && rnd() < 0.5 ? { fbclid: `fb.${tok(16)}` } : prior === 'google' && rnd() < 0.6 ? { gclid: `Cj0${tok(20)}` } : {});
      mk('last', utm.source, utm.medium, camp, at, ch === 'meta' && rnd() < 0.5 ? { fbclid: `fb.${tok(16)}` } : ch === 'google' && rnd() < 0.6 ? { gclid: `Cj0${tok(20)}` } : {});
    } else {
      mk('first', utm.source, utm.medium, camp, at, ch === 'meta' && rnd() < 0.5 ? { fbclid: `fb.${tok(16)}` } : ch === 'google' && rnd() < 0.6 ? { gclid: `Cj0${tok(20)}` } : {});
    }
    touches.push(l.id);
  }
  for (let i = 0; i < touchVals.length; i += 500) {
    await db.execute(sql`insert into utm_touches (organisation_id, lead_id, contact_id, touch, utm_source, utm_medium, utm_campaign, fbclid, gclid, landing_page, occurred_at)
      values ${sql.join(touchVals.slice(i, i + 500), sql`, `)}`);
  }

  // 2. Ad spend, last 120 days (deterministic daily amounts in paise).
  const spend: ReturnType<typeof sql>[] = [];
  const today = new Date(Date.now() + 330 * 60_000);
  const day = (n: number) => new Date(today.getTime() - n * 86_400_000).toISOString().slice(0, 10);
  for (let n = 1; n <= 120; n++) {
    const d = day(n);
    for (const c of metaCamps) { const r = 1200 + Math.round(rnd() * 1600); spend.push(sql`(${orgId}, 'meta', ${c.id}, ${c.code}, ${d}::date, ${r * 100}, ${r * 9}, ${Math.round(r * 0.11)}, ${Math.round(rnd() * 3)}, 'api')`); }
    for (const c of googleCamps) { const r = 1800 + Math.round(rnd() * 1700); spend.push(sql`(${orgId}, 'google', ${c.id}, ${c.code}, ${d}::date, ${r * 100}, ${r * 3}, ${Math.round(r * 0.14)}, ${Math.round(rnd() * 2)}, 'api')`); }
    for (const p of ['99acres', 'magicbricks'] as const) spend.push(sql`(${orgId}, ${p}, ${portalCamp?.id ?? null}, ${portalCamp?.code ?? `${p}-package`}, ${d}::date, ${(900 + Math.round(rnd() * 200)) * 100}, null, null, null, 'import')`);
    spend.push(sql`(${orgId}, 'housing', null, 'housing-package', ${d}::date, ${(700 + Math.round(rnd() * 150)) * 100}, null, null, null, 'import')`);
    if (d.endsWith('-01') && hoardingCamp) spend.push(sql`(${orgId}, 'hoarding', ${hoardingCamp.id}, ${hoardingCamp.code}, ${d}::date, ${1_50_000_00}, null, null, null, 'manual')`);
  }
  if (printCamp) spend.push(sql`(${orgId}, 'print', ${printCamp.id}, ${printCamp.code}, ${day(40)}::date, ${85_000_00}, null, null, null, 'manual')`);
  for (let i = 0; i < spend.length; i += 500) {
    await db.execute(sql`insert into ad_spend (organisation_id, platform, campaign_id, external_campaign_id, date, spend_paise, impressions, clicks, platform_leads, source)
      values ${sql.join(spend.slice(i, i + 500), sql`, `)} on conflict do nothing`);
  }

  // 3. Ads-matching consent for most people who already agreed to marketing; a few withdraw.
  const mkt = await q<{ contactId: string }>(db, sql`
    select distinct on (contact_id) contact_id as "contactId" from contact_consents
    where organisation_id = ${orgId} and purpose = 'marketing' and status = 'granted' order by contact_id`);
  const consentVals: ReturnType<typeof sql>[] = [];
  for (const m of mkt) {
    const r = rnd();
    if (r < 0.65) consentVals.push(sql`(${orgId}, ${m.contactId}, 'ads_matching', 'granted', 'website_form:consent', 'v1-demo', ${JSON.stringify({ text: 'Use my phone and email to show me relevant ads (demo)' })}::jsonb)`);
    else if (r < 0.7) consentVals.push(sql`(${orgId}, ${m.contactId}, 'ads_matching', 'withdrawn', 'preference_centre', 'v1-demo', null)`);
  }
  for (let i = 0; i < consentVals.length; i += 500) {
    await db.execute(sql`insert into contact_consents (organisation_id, contact_id, purpose, status, source, notice_version, evidence) values ${sql.join(consentVals.slice(i, i + 500), sql`, `)}`);
  }

  // 4. An ads audience from active buyers, already uploaded to Meta once.
  const [seg] = await q<{ id: string }>(db, sql`
    insert into segments (organisation_id, name, entity, definition, is_dynamic, created_by)
    values (${orgId}, 'Active buyers for ads (demo)', 'contacts', ${JSON.stringify({ and: [{ field: 'intent', op: 'in', value: ['buy', 'invest'] }, { field: 'status', op: 'in', value: ['new', 'open'] }] })}::jsonb, true, ${director})
    returning id`);
  await db.execute(sql`
    insert into segment_members (organisation_id, segment_id, contact_id, lead_id)
    select distinct on (l.contact_id) ${orgId}::uuid, ${seg!.id}::uuid, l.contact_id, l.id from leads l
    where l.organisation_id = ${orgId} and l.deleted_at is null and l.intent in ('buy', 'invest') and l.status in ('new', 'open')
    order by l.contact_id, l.created_at desc on conflict do nothing`);
  const [counts] = await q<{ members: number; consented: number }>(db, sql`
    with latest as (select distinct on (contact_id, purpose) contact_id, purpose, status from contact_consents where purpose in ('ads_matching', 'marketing') order by contact_id, purpose, captured_at desc)
    select count(*)::int as members, count(*) filter (where not c.do_not_contact and coalesce(a.status::text, '') <> 'withdrawn' and coalesce(k.status::text, '') <> 'withdrawn' and (a.status = 'granted' or k.status = 'granted'))::int as consented
    from segment_members m join contacts c on c.id = m.contact_id left join latest a on a.contact_id = c.id and a.purpose = 'ads_matching' left join latest k on k.contact_id = c.id and k.purpose = 'marketing'
    where m.segment_id = ${seg!.id}`);
  await db.execute(sql`update segments set member_count = ${counts!.members}, last_computed_at = now() where id = ${seg!.id}`);
  await db.execute(sql`
    insert into audience_syncs (organisation_id, segment_id, platform, external_audience_id, status, last_synced_at, uploaded_count, matched_count, created_by)
    values (${orgId}, ${seg!.id}, 'meta', 'mock_meta_aud_demo', 'succeeded', now() - interval '2 days', ${counts!.consented}, ${Math.round(counts!.consented * 0.6)}, ${director})`);

  // 5. Offline conversions for completed visits by ad leads in the last 45 days.
  const visits = await q<{ id: string; leadId: string; at: string; source: string | null; phone: string | null; email: string | null; ads: string | null; mkt: string | null; dnc: boolean }>(db, sql`
    select v.id, v.lead_id as "leadId", coalesce(v.check_out_at, v.scheduled_end) as at, s.name as source, c.primary_phone as phone, c.primary_email as email, c.do_not_contact as dnc,
      (select cc.status::text from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'ads_matching' order by cc.captured_at desc limit 1) as ads,
      (select cc.status::text from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'marketing' order by cc.captured_at desc limit 1) as mkt
    from visits v join leads l on l.id = v.lead_id join contacts c on c.id = l.contact_id left join lead_sources s on s.id = l.source_id
    where v.organisation_id = ${orgId} and v.status = 'completed' and v.deleted_at is null and coalesce(v.check_out_at, v.scheduled_end) > now() - interval '45 days'`);
  let conversions = 0;
  for (const v of visits) {
    const ch = channelOf({ sourceName: v.source });
    if (ch !== 'meta' && ch !== 'google') continue;
    const allowed = !v.dnc && v.ads !== 'withdrawn' && v.mkt !== 'withdrawn' && (v.ads === 'granted' || v.mkt === 'granted');
    const input = { eventName: ch === 'meta' ? 'SiteVisit' : 'site_visit', eventId: `visit_done.${v.id}`, eventTime: new Date(v.at), phone: toE164(v.phone), email: normaliseEmail(v.email) };
    const payload = !allowed ? {} : ch === 'meta' ? buildMetaCapiPayload(input) : buildGoogleOfflinePayload(input, 'customers/0/conversionActions/0');
    await db.execute(sql`
      insert into conversion_events (organisation_id, platform, event_name, lead_id, event_time, external_event_id, status, payload, sent_at, error)
      values (${orgId}, ${ch}, 'visit_done', ${v.leadId}, ${v.at}, ${input.eventId}, ${allowed ? 'sent' : 'skipped_no_consent'},
        ${JSON.stringify(allowed ? { ...payload, _delivery: { mode: 'mock' } } : {})}::jsonb, ${allowed ? v.at : null}, ${allowed ? null : 'No ads matching or marketing consent on record'})
      on conflict do nothing`);
    conversions++;
  }

  // 6. Budget requests: one approved, one waiting for a director, one rejected.
  const budget = async (campaign: { id: string } | null | undefined, rupees: number, by: string, status: 'pending' | 'approved' | 'rejected', why: string, decider: string | null, startDays: number) => {
    const [b] = await q<{ id: string }>(db, sql`
      insert into budget_requests (organisation_id, campaign_id, amount_paise, period_start, period_end, justification, status, requested_by, created_by)
      values (${orgId}, ${campaign?.id ?? null}, ${rupees * 100}, ${day(-startDays)}::date, ${day(-startDays - 30)}::date, ${why}, ${status}, ${by}, ${by}) returning id`);
    const [a] = await q<{ id: string }>(db, sql`
      insert into approval_requests (organisation_id, kind, entity_type, entity_id, requested_by, approver_id, status, payload, decided_at)
      values (${orgId}, 'budget', 'budget_requests', ${b!.id}, ${by}, ${decider}, ${status}, ${JSON.stringify({ amountPaise: rupees * 100 })}::jsonb, ${decider ? sql`now() - interval '3 days'` : null}) returning id`);
    await db.execute(sql`update budget_requests set approval_request_id = ${a!.id} where id = ${b!.id}`);
  };
  await budget(metaCamps[0], 60_000, manager, 'approved', 'Lead cost dropped after the new carousel ads; extend for another month (demo).', director, -10);
  await budget(googleCamps[0], 2_50_000, manager, 'pending', 'Launch month search push for the project (demo request).', null, 3);
  await budget(hoardingCamp, 1_20_000, manager, 'rejected', 'Second hoarding near the station (demo request).', director, 5);

  // 7. NPS: surveys to recent visitors, most answered.
  const npsTargets = await q<{ contactId: string; leadId: string; visitId: string; at: string }>(db, sql`
    select distinct on (v.contact_id) v.contact_id as "contactId", v.lead_id as "leadId", v.id as "visitId", coalesce(v.check_out_at, v.scheduled_end) as at
    from visits v where v.organisation_id = ${orgId} and v.status = 'completed' and v.lead_id is not null and v.deleted_at is null
    order by v.contact_id, v.scheduled_end desc limit 28`);
  const COMMENTS = ['Quick replies on WhatsApp, thank you.', 'The agent knew the building well.', 'Visit started 20 minutes late.', 'Please share floor plans before the visit.', null, null, 'Good options within budget.'];
  const scores: number[] = [];
  for (const [i, t] of npsTargets.entries()) {
    const answered = i % 7 !== 6;
    const score = answered ? pick([10, 10, 9, 9, 9, 8, 8, 7, 6, 4, 10, 9]) : null;
    if (score != null) scores.push(score);
    await db.execute(sql`
      insert into feedback_responses (organisation_id, kind, contact_id, lead_id, visit_id, score, comment, submitted_at, token, created_at)
      values (${orgId}, 'nps', ${t.contactId}, ${t.leadId}, ${t.visitId}, ${score}, ${answered ? pick(COMMENTS) : null},
        ${answered ? sql`least(now(), ${t.at}::timestamptz + interval '1 day')` : null}, ${`demo${tok(24)}`}, least(now(), ${t.at}::timestamptz + interval '2 hours'))`);
  }

  // 8. Referral codes for clients who closed; a few already brought friends.
  const closers = await q<{ contactId: string; name: string }>(db, sql`
    select distinct on (l.contact_id) l.contact_id as "contactId", c.full_name as name from leads l join contacts c on c.id = l.contact_id
    where l.organisation_id = ${orgId} and l.deleted_at is null and (l.won_at is not null or exists (select 1 from bookings b where b.lead_id = l.id and b.status = 'confirmed'))
    order by l.contact_id limit 6`);
  const referred = await q<{ id: string }>(db, sql`
    select l.id from leads l join lead_sources s on s.id = l.source_id where l.organisation_id = ${orgId} and s.name = 'Referral' and l.deleted_at is null order by l.created_at limit 4`);
  let refs = 0;
  for (const [i, c] of closers.entries()) {
    const stem = (c.name.split(' ')[0] ?? 'FRIEND').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'FRIEND';
    const code = `${stem}-${tok(4).toUpperCase().replace(/[^A-Z2-9]/g, 'K')}`;
    const lead = referred[i];
    await db.execute(sql`
      insert into referrals (organisation_id, referrer_contact_id, referred_lead_id, code, reward_status, reward_paise, created_by)
      values (${orgId}, ${c.contactId}, ${lead?.id ?? null}, ${code}, ${i === 0 && lead ? 'paid' : 'none'}, ${i === 0 && lead ? 5_000_00 : null}, ${director}) on conflict do nothing`);
    if (lead) await db.execute(sql`update leads set referred_by_contact_id = ${c.contactId} where id = ${lead.id}`);
    refs++;
  }

  return { journeys: touches.length, spendRows: spend.length, adsConsents: consentVals.length, audience: counts, conversions, nps: npsOf(scores).nps, referrals: refs };
}
