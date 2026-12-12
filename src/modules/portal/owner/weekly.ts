// Weekly listing report for owners, sent on WhatsApp through the outbound path (mock unless LIVE_MODE=true + keys).
// Runs from the daily digest cron (08:30 IST) on Mondays; callable with any clock for tests.
// One report per owner per ISO week (IST): the report's activity row carries the week and a snapshot of each
// listing's view and share counters, so next week's numbers are the change since this report.
// Owners without a live listing, or who cannot get WhatsApp service messages (opted out, DND, no number), are skipped.
import 'server-only';
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg, type Tx } from '@/db/client';
import { SKIP_LABEL } from '@/modules/outbound/eligibility';
import { eligibilityOf, loadFacts } from '@/modules/outbound/facts';
import { sendOutbound } from '@/modules/outbound/send';
import { recordActivity } from '@/modules/timeline/write';
import { isoWeek, weeklyReportText, type WeeklyListingStat } from './format';
import { ownedProperties } from './queries';

export const REPORT_KIND = 'owner_weekly_report';
const SITE = () => (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export interface WeeklyRunResult {
  week: string;
  sent: number;
  skipped: { contactId: string; reason: string }[];
  already: number;
}

/** Monday in IST. */
export function isReportDay(now: Date): boolean {
  return new Date(now.getTime() + 330 * 60_000).getUTCDay() === 1;
}

/** Cron entry: does nothing except on Mondays. */
export async function ownerWeeklyTick(now = new Date()): Promise<WeeklyRunResult | null> {
  if (!isReportDay(now)) return null;
  return ownerWeeklyReports(now);
}

async function reportFor(tx: Tx, orgId: string, orgName: string, contactId: string, week: string, now: Date): Promise<'sent' | 'already' | { skip: string }> {
  const [prev] = (await tx.execute(sql`
    select meta from activities where contact_id = ${contactId} and type = 'whatsapp' and meta->>'kind' = ${REPORT_KIND}
    order by occurred_at desc limit 1`)) as unknown as { meta: { week?: string; views?: Record<string, number>; shares?: Record<string, number> } }[];
  if (prev?.meta?.week === week) return 'already';
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const until = now.toISOString();
  const rows = (await tx.execute(sql`
    select l.id, l.code, l.title, l.view_count, l.share_count,
      (select count(*) from lead_enquiries e where e.listing_id = l.id and not e.is_duplicate and e.received_at > ${since}::timestamptz and e.received_at <= ${until}::timestamptz) as enq,
      (select count(*) from visit_listings vl join visits v on v.id = vl.visit_id where vl.listing_id = l.id and vl.deleted_at is null and v.deleted_at is null
        and v.status in ('checked_in','completed') and v.scheduled_start > ${since}::timestamptz and v.scheduled_start <= ${until}::timestamptz) as vis
    from listings l
    where l.deleted_at is null and l.status = 'available' and l.is_published and l.property_id in ${ownedProperties(contactId)}
    order by l.code`)) as unknown as Record<string, unknown>[];
  if (!rows.length) return { skip: 'No live listing' };
  const facts = await loadFacts(tx, 'whatsapp', [contactId]);
  const f = facts.get(contactId);
  const ok = eligibilityOf('whatsapp', 'service', f);
  if (!ok.ok) return { skip: SKIP_LABEL[ok.reason] };
  const views: Record<string, number> = {};
  const shares: Record<string, number> = {};
  const stats: WeeklyListingStat[] = rows.map((r) => {
    const id = String(r.id);
    views[id] = Number(r.view_count ?? 0);
    shares[id] = Number(r.share_count ?? 0);
    const pv = prev?.meta?.views?.[id];
    const ps = prev?.meta?.shares?.[id];
    return {
      code: String(r.code), title: String(r.title),
      views: Math.max(0, views[id]! - (pv ?? 0)), shares: Math.max(0, shares[id]! - (ps ?? 0)),
      enquiries: Number(r.enq ?? 0), visits: Number(r.vis ?? 0),
    };
  });
  const body = weeklyReportText({ firstName: f!.firstName ?? f!.fullName.split(' ')[0] ?? '', orgName, stats, portalUrl: `${SITE()}/portal/owner` });
  const res = await sendOutbound(tx, { orgId, actorUserId: null, channel: 'whatsapp', contactId, address: f!.address!, body });
  await recordActivity(tx, {
    orgId, type: 'whatsapp', subjectType: 'contact', subjectId: contactId, contactId,
    title: 'Weekly listing report sent on WhatsApp', body: res.status === 'failed' ? `Not delivered: ${res.error ?? 'provider error'}` : `${stats.length} listing${stats.length === 1 ? '' : 's'}`,
    meta: { kind: REPORT_KIND, week, views, shares, messageId: res.messageId, status: res.status }, refTable: 'messages', refId: res.messageId, occurredAt: now, touchLead: false,
  });
  return 'sent';
}

export async function ownerWeeklyReports(now = new Date(), opts: { orgId?: string; contactIds?: string[] } = {}): Promise<WeeklyRunResult> {
  const week = isoWeek(now);
  const owners = (await ownerDb().execute(sql`
    select distinct po.organisation_id, po.contact_id, o.name as org_name
    from property_owners po
    join listings l on l.property_id = po.property_id and l.deleted_at is null and l.status = 'available' and l.is_published
    join organisations o on o.id = po.organisation_id and o.deleted_at is null
    where po.deleted_at is null
      ${opts.orgId ? sql`and po.organisation_id = ${opts.orgId}` : sql``}
      ${opts.contactIds ? sql`and po.contact_id = any(${`{${opts.contactIds.join(',')}}`}::uuid[])` : sql``}
    order by po.organisation_id
    limit 5000`)) as unknown as { organisation_id: string; contact_id: string; org_name: string }[];
  const out: WeeklyRunResult = { week, sent: 0, skipped: [], already: 0 };
  for (const o of owners) {
    // One transaction per owner, so one failure does not hold back the rest.
    try {
      const r = await withOrg({ orgId: o.organisation_id }, (tx) => reportFor(tx, o.organisation_id, o.org_name, o.contact_id, week, now));
      if (r === 'sent') out.sent++;
      else if (r === 'already') out.already++;
      else out.skipped.push({ contactId: o.contact_id, reason: r.skip });
    } catch (e) {
      out.skipped.push({ contactId: o.contact_id, reason: e instanceof Error ? e.message : 'failed' });
    }
  }
  return out;
}
