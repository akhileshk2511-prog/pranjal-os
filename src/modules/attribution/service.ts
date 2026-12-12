// ROI report: leads created in a period, their touch journeys and outcomes, against ad spend in the same period.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { pgArray } from '@/modules/outbound/sql';
import { channelOf, CHANNEL_LABEL, rollUp, type AttributionModel, type Channel, type LeadJourney, type RoiRow } from './models';

const rows = async <T,>(tx: Tx, q: ReturnType<typeof sql>): Promise<T[]> => (await tx.execute(q)) as unknown as T[];

export interface RoiReport {
  model: AttributionModel;
  from: string;
  to: string;
  channels: (RoiRow & { label: string })[];
  campaigns: (RoiRow & { label: string })[];
  totals: RoiRow;
}

export async function buildJourneys(tx: Tx, from: string, to: string): Promise<LeadJourney[]> {
  const leads = await rows<{ id: string; campaignId: string | null; sourceName: string | null; visits: number; closures: number; revenuePaise: number }>(tx, sql`
    select l.id, l.campaign_id as "campaignId", s.name as "sourceName",
      (select count(*)::int from visits v where v.lead_id = l.id and v.status = 'completed' and v.deleted_at is null) as visits,
      greatest(
        (select count(*)::int from bookings b where b.lead_id = l.id and b.status = 'confirmed' and b.deleted_at is null),
        (select count(*)::int from deals d where d.lead_id = l.id and d.status = 'won' and d.deleted_at is null)) as closures,
      coalesce((select sum(c.amount_paise)::float8 from commissions c
        left join bookings b on b.id = c.booking_id left join deals d on d.id = c.deal_id
        where c.beneficiary = 'firm' and c.status in ('due', 'invoiced', 'paid', 'settled') and c.deleted_at is null
          and (b.lead_id = l.id or d.lead_id = l.id)), 0) as "revenuePaise"
    from leads l left join lead_sources s on s.id = l.source_id
    where l.deleted_at is null and l.created_at >= ${from}::date and l.created_at < (${to}::date + 1)`);
  if (!leads.length) return [];
  const touches = await rows<{ leadId: string; utmSource: string | null; utmMedium: string | null; fbclid: string | null; gclid: string | null; campaignId: string | null }>(tx, sql`
    select t.lead_id as "leadId", t.utm_source as "utmSource", t.utm_medium as "utmMedium", t.fbclid, t.gclid, c.id as "campaignId"
    from utm_touches t left join campaigns c on c.code = t.utm_campaign and c.deleted_at is null
    where t.lead_id = any(${pgArray(leads.map((l) => l.id))}::uuid[]) order by t.lead_id, t.occurred_at`);
  const byLead = new Map<string, typeof touches>();
  for (const t of touches) byLead.set(t.leadId, [...(byLead.get(t.leadId) ?? []), t]);
  return leads.map((l) => {
    const ts = byLead.get(l.id);
    const list = ts?.length
      ? ts.map((t) => ({ channel: channelOf({ ...t, sourceName: l.sourceName }), campaignId: t.campaignId ?? l.campaignId }))
      : [{ channel: channelOf({ sourceName: l.sourceName }), campaignId: l.campaignId }];
    return { touches: list, visits: l.visits, bookings: l.closures, revenuePaise: l.revenuePaise };
  });
}

export async function roiReport(s: Session, model: AttributionModel, from: string, to: string): Promise<RoiReport> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const journeys = await buildJourneys(tx, from, to);
    const spend = await rows<{ platform: string; campaignId: string | null; paise: number }>(tx, sql`
      select platform, campaign_id as "campaignId", sum(spend_paise)::float8 as paise from ad_spend
      where deleted_at is null and date between ${from}::date and ${to}::date group by 1, 2`);
    const byChannel: Record<string, number> = {};
    const byCampaign: Record<string, number> = {};
    for (const r of spend) {
      byChannel[r.platform] = (byChannel[r.platform] ?? 0) + r.paise;
      if (r.campaignId) byCampaign[r.campaignId] = (byCampaign[r.campaignId] ?? 0) + r.paise;
    }
    const names = new Map((await rows<{ id: string; name: string }>(tx, sql`select id, name from campaigns where deleted_at is null`)).map((c) => [c.id, c.name]));
    const channels = rollUp(journeys, model, (t) => t.channel, byChannel).map((r) => ({ ...r, label: CHANNEL_LABEL[r.key as Channel] ?? r.key }));
    const campaigns = rollUp(journeys, model, (t) => t.campaignId, byCampaign).map((r) => ({ ...r, label: names.get(r.key) ?? 'Removed campaign' }));
    const sum = (k: keyof RoiRow) => channels.reduce((a, r) => a + ((r[k] as number | null) ?? 0), 0);
    const spendTotal = sum('spendPaise');
    const leadsTotal = journeys.length;
    const visits = journeys.reduce((a, j) => a + j.visits, 0);
    const bookings = journeys.reduce((a, j) => a + j.bookings, 0);
    const revenuePaise = journeys.reduce((a, j) => a + j.revenuePaise, 0);
    const per = (n: number) => (spendTotal > 0 && n > 0 ? Math.round(spendTotal / n) : null);
    return {
      model, from, to, channels, campaigns,
      totals: { key: 'total', leads: leadsTotal, visits, bookings, revenuePaise, spendPaise: spendTotal, costPerLeadPaise: per(leadsTotal), costPerVisitPaise: per(visits), costPerBookingPaise: per(bookings), roi: spendTotal > 0 ? (revenuePaise - spendTotal) / spendTotal : null },
    };
  });
}
