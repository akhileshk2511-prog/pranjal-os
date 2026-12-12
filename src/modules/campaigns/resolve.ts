// Campaign attribution resolvers.
// - By tracking email / number / SMS short code: used by webhooks and inbound email or call handlers that do not
//   know the organisation yet. These addresses are globally unique, so they resolve the org too. They run on the
//   owner connection (cross-org lookup, read only) and return ids only.
// - In a transaction (org known): resolveCampaignInTx picks the campaign for captureLead from an explicit id or a
//   utm_campaign that matches a campaign code.
import 'server-only';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { ownerDb, type Tx } from '@/db/client';
import { campaigns, leadSources, smsShortCodes, trackingEmails, trackingNumbers } from '@/db/schema';

export interface CampaignMatch {
  orgId: string;
  campaignId: string | null;
  /** lead_sources.key linked to the tracking entry, when set (e.g. "hoarding", "99acres"). */
  sourceKey: string | null;
}
export interface TrackingNumberMatch extends CampaignMatch {
  trackingNumberId: string;
  number: string;
  label: string | null;
  /** user id, team id or IVR flow key the call should ring. */
  forwardTo: string | null;
}
export interface TrackingEmailMatch extends CampaignMatch {
  trackingEmailId: string;
  address: string;
  /** Portal email parser key: 99acres, magicbricks, housing, nobroker, square_yards. */
  parser: string | null;
}
export interface ShortCodeMatch extends CampaignMatch {
  shortCodeId: string;
  shortCode: string;
  keyword: string;
}

/** Digits in a canonical form: Indian numbers as 91 + 10 digits, others as given. */
export function normaliseNumber(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = `91${d.slice(1)}`;
  else if (d.length === 10) d = `91${d}`;
  else if (d.startsWith('0091')) d = d.slice(2);
  return d;
}

/** "Leads+Lokhandwala@Inbound.Local" and "<leads+lokhandwala@inbound.local>" both become "leads+lokhandwala@inbound.local". */
export function normaliseEmail(input: string): string {
  const m = /<([^>]+)>/.exec(input);
  return (m ? m[1]! : input).trim().toLowerCase();
}

export function normaliseKeyword(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, ' ');
}

async function sourceKeyFor(id: string | null): Promise<string | null> {
  if (!id) return null;
  const [s] = await ownerDb().select({ key: leadSources.key }).from(leadSources).where(eq(leadSources.id, id)).limit(1);
  return s?.key ?? null;
}

export async function resolveCampaignByNumber(number: string): Promise<TrackingNumberMatch | null> {
  const digits = normaliseNumber(number);
  if (digits.length < 6) return null;
  const [row] = await ownerDb()
    .select({
      id: trackingNumbers.id,
      orgId: trackingNumbers.organisationId,
      campaignId: trackingNumbers.campaignId,
      sourceId: trackingNumbers.sourceId,
      number: trackingNumbers.number,
      label: trackingNumbers.label,
      forwardTo: trackingNumbers.forwardTo,
    })
    .from(trackingNumbers)
    .where(
      and(
        isNull(trackingNumbers.deletedAt),
        eq(trackingNumbers.isActive, true),
        sql`(case when length(regexp_replace(${trackingNumbers.number}, '\\D', '', 'g')) = 10 then '91' || regexp_replace(${trackingNumbers.number}, '\\D', '', 'g') else regexp_replace(${trackingNumbers.number}, '\\D', '', 'g') end) = ${digits}`,
      ),
    )
    .limit(1);
  if (!row) return null;
  return {
    orgId: row.orgId,
    campaignId: row.campaignId,
    sourceKey: await sourceKeyFor(row.sourceId),
    trackingNumberId: row.id,
    number: row.number,
    label: row.label,
    forwardTo: row.forwardTo,
  };
}

export async function resolveCampaignByTrackingEmail(address: string): Promise<TrackingEmailMatch | null> {
  const addr = normaliseEmail(address);
  if (!addr.includes('@')) return null;
  const [row] = await ownerDb()
    .select({
      id: trackingEmails.id,
      orgId: trackingEmails.organisationId,
      campaignId: trackingEmails.campaignId,
      sourceId: trackingEmails.sourceId,
      address: trackingEmails.address,
      parser: trackingEmails.parser,
    })
    .from(trackingEmails)
    .where(and(isNull(trackingEmails.deletedAt), eq(trackingEmails.isActive, true), sql`lower(${trackingEmails.address}) = ${addr}`))
    .limit(1);
  if (!row) return null;
  return {
    orgId: row.orgId,
    campaignId: row.campaignId,
    sourceKey: await sourceKeyFor(row.sourceId),
    trackingEmailId: row.id,
    address: row.address,
    parser: row.parser,
  };
}

/** SMS "PRANJAL LOKH" to 56161: shortCode 56161, keyword "PRANJAL LOKH" (first word is enough when unique). */
export async function resolveCampaignByShortCode(shortCode: string, keywordOrBody: string): Promise<ShortCodeMatch | null> {
  const code = shortCode.replace(/\D/g, '') || shortCode.trim();
  const body = normaliseKeyword(keywordOrBody);
  const rows = await ownerDb()
    .select({
      id: smsShortCodes.id,
      orgId: smsShortCodes.organisationId,
      campaignId: smsShortCodes.campaignId,
      shortCode: smsShortCodes.shortCode,
      keyword: smsShortCodes.keyword,
    })
    .from(smsShortCodes)
    .where(and(isNull(smsShortCodes.deletedAt), eq(smsShortCodes.isActive, true), eq(smsShortCodes.shortCode, code)));
  // Longest keyword that prefixes the message body wins.
  const hit = rows
    .filter((r) => body === normaliseKeyword(r.keyword) || body.startsWith(`${normaliseKeyword(r.keyword)} `))
    .sort((a, b) => b.keyword.length - a.keyword.length)[0];
  if (!hit) return null;
  return { orgId: hit.orgId, campaignId: hit.campaignId, sourceKey: 'sms', shortCodeId: hit.id, shortCode: hit.shortCode, keyword: hit.keyword };
}

/**
 * Campaign for a lead being captured (org-scoped transaction). An explicit id wins if it belongs to this org,
 * else a utm_campaign equal to a campaign code (case-insensitive). Ended or deleted campaigns are ignored.
 */
export async function resolveCampaignInTx(tx: Tx, hint: { campaignId?: string | null; utmCampaign?: string | null }): Promise<string | null> {
  if (hint.campaignId) {
    const [c] = await tx
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(and(eq(campaigns.id, hint.campaignId), isNull(campaigns.deletedAt)))
      .limit(1);
    if (c) return c.id;
  }
  const code = hint.utmCampaign?.trim().toLowerCase();
  if (code) {
    const [c] = await tx
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(and(sql`lower(${campaigns.code}) = ${code}`, isNull(campaigns.deletedAt), sql`${campaigns.status} <> 'ended'`))
      .limit(1);
    if (c) return c.id;
  }
  return null;
}
