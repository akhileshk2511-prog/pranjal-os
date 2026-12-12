// Offline conversions: record one row per platform for a CRM milestone (deduped by event id), then deliver
// each row through the Meta CAPI or Google Ads adapter. Rows hold hashed identifiers only.
import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { googleAds } from '@/integrations/google-ads';
import { metaCapi } from '@/integrations/meta-capi';
import { toE164, normaliseEmail } from '@/modules/audiences/hash';
import { adsConsentAllowed, CONVERSION_EVENTS, eventIdFor, platformsFor, type AdPlatform, type ConversionEvent } from './rules';

const rows = async <T,>(tx: Tx, q: ReturnType<typeof sql>): Promise<T[]> => (await tx.execute(q)) as unknown as T[];

export interface TrackInput {
  event: ConversionEvent;
  leadId: string;
  /** The CRM record behind the event (visit id, booking id ...). Makes the event id stable. */
  refId: string;
  valuePaise?: number | null;
  dealId?: string | null;
  eventTime?: Date;
  /** Force platforms (tests, manual resend). Defaults to the platforms that brought the lead in. */
  platforms?: AdPlatform[];
}

export interface TrackResult {
  pending: string[];
  skipped: number;
  duplicates: number;
}

interface LeadFacts {
  id: string;
  phone: string | null;
  email: string | null;
  dnc: boolean;
  source: string | null;
  ads: 'granted' | 'withdrawn' | null;
  mkt: 'granted' | 'withdrawn' | null;
}

export async function recordConversions(tx: Tx, orgId: string, i: TrackInput): Promise<TrackResult> {
  const [lead] = await rows<LeadFacts>(tx, sql`
    select l.id, c.primary_phone as phone, c.primary_email as email, c.do_not_contact as dnc, s.name as source,
      (select cc.status from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'ads_matching' order by cc.captured_at desc limit 1) as ads,
      (select cc.status from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'marketing' order by cc.captured_at desc limit 1) as mkt
    from leads l join contacts c on c.id = l.contact_id left join lead_sources s on s.id = l.source_id
    where l.id = ${i.leadId} and l.deleted_at is null`);
  if (!lead) return { pending: [], skipped: 0, duplicates: 0 };
  const touches = await rows<{ utmSource: string | null; fbclid: string | null; gclid: string | null }>(tx, sql`
    select utm_source as "utmSource", fbclid, gclid from utm_touches where lead_id = ${i.leadId} order by occurred_at`);
  const platforms = i.platforms ?? platformsFor(touches, lead.source);
  const allowed = adsConsentAllowed({ adsMatching: lead.ads ?? undefined, marketing: lead.mkt ?? undefined, doNotContact: lead.dnc });
  const meta = CONVERSION_EVENTS[i.event];
  const eventId = eventIdFor(i.event, i.refId);
  const eventTime = i.eventTime ?? new Date();
  const fbclid = touches.find((t) => t.fbclid)?.fbclid ?? null;
  const gclid = [...touches].reverse().find((t) => t.gclid)?.gclid ?? null;
  const input = { eventName: meta.meta, eventId, eventTime, phone: toE164(lead.phone), email: normaliseEmail(lead.email), valuePaise: i.valuePaise ?? null, fbclid, gclid };

  const out: TrackResult = { pending: [], skipped: 0, duplicates: 0 };
  for (const p of platforms) {
    const payload = !allowed ? {} : p === 'meta' ? metaCapi.buildPayload(input) : googleAds.buildPayload(input, meta.google);
    const status = allowed ? 'pending' : 'skipped_no_consent';
    const [row] = await rows<{ id: string }>(tx, sql`
      insert into conversion_events (organisation_id, platform, event_name, lead_id, deal_id, value_paise, event_time, external_event_id, status, payload, error)
      values (${orgId}, ${p}, ${i.event}, ${i.leadId}, ${i.dealId ?? null}, ${i.valuePaise ?? null}, ${eventTime.toISOString()}, ${eventId}, ${status},
        ${JSON.stringify(payload)}::jsonb, ${allowed ? null : 'No ads matching or marketing consent on record'})
      on conflict (organisation_id, platform, external_event_id) do nothing
      returning id`);
    if (!row) out.duplicates++;
    else if (allowed) out.pending.push(row.id);
    else out.skipped++;
  }
  return out;
}

/** Sends one pending row. Safe to call twice: only pending or failed rows are sent. */
export async function deliverConversion(tx: Tx, id: string): Promise<'sent' | 'failed' | 'noop'> {
  const [r] = await rows<{ id: string; platform: AdPlatform; status: string; payload: Record<string, unknown>; eventId: string }>(tx, sql`
    select id, platform, status, payload, external_event_id as "eventId" from conversion_events where id = ${id} for update`);
  if (!r || (r.status !== 'pending' && r.status !== 'failed')) return 'noop';
  const res = r.platform === 'meta' ? await metaCapi.sendPayload(r.payload, r.eventId) : await googleAds.sendPayload(r.payload, r.eventId);
  await tx.execute(sql`
    update conversion_events set status = ${res.ok ? 'sent' : 'failed'}, sent_at = ${res.ok ? new Date().toISOString() : null}, error = ${res.error ?? null},
      payload = payload || ${JSON.stringify({ _delivery: { mode: res.mode, response: res.response } })}::jsonb, updated_at = now()
    where id = ${id}`);
  return res.ok ? 'sent' : 'failed';
}
