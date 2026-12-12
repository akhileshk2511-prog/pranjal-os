// Audience sync: segment members -> consent filter -> normalised and hashed identifiers -> Meta / Google.
import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { googleAds } from '@/integrations/google-ads';
import { metaCapi } from '@/integrations/meta-capi';
import { adsConsentAllowed, type AdPlatform } from '@/modules/conversions/rules';
import { hashForGoogle, hashForMeta } from './hash';

const rows = async <T,>(tx: Tx, q: ReturnType<typeof sql>): Promise<T[]> => (await tx.execute(q)) as unknown as T[];

export interface AudienceBuild {
  total: number;
  eligible: number;
  skippedNoConsent: number;
  skippedNoIdentifier: number;
  meta: { ph?: string; em?: string }[];
  google: { hashedPhoneNumber?: string; hashedEmail?: string }[];
}

interface MemberFacts {
  phone: string | null;
  email: string | null;
  dnc: boolean;
  suppressed: boolean;
  ads: 'granted' | 'withdrawn' | null;
  mkt: 'granted' | 'withdrawn' | null;
}

export async function buildAudience(tx: Tx, segmentId: string): Promise<AudienceBuild> {
  const members = await rows<MemberFacts>(tx, sql`
    select c.primary_phone as phone, c.primary_email as email, c.do_not_contact as dnc,
      exists (select 1 from suppression_list s where s.deleted_at is null and s.reason in ('opt_out', 'complaint')
        and s.value in (c.primary_phone, c.primary_email, c.whatsapp_phone)) as suppressed,
      (select cc.status from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'ads_matching' order by cc.captured_at desc limit 1) as ads,
      (select cc.status from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'marketing' order by cc.captured_at desc limit 1) as mkt
    from segment_members m join contacts c on c.id = m.contact_id and c.deleted_at is null
    where m.segment_id = ${segmentId}`);
  const out: AudienceBuild = { total: members.length, eligible: 0, skippedNoConsent: 0, skippedNoIdentifier: 0, meta: [], google: [] };
  for (const m of members) {
    if (m.suppressed || !adsConsentAllowed({ adsMatching: m.ads ?? undefined, marketing: m.mkt ?? undefined, doNotContact: m.dnc })) {
      out.skippedNoConsent++;
      continue;
    }
    const meta = hashForMeta(m);
    if (!meta.ph && !meta.em) {
      out.skippedNoIdentifier++;
      continue;
    }
    out.eligible++;
    out.meta.push(meta);
    out.google.push(hashForGoogle(m));
  }
  return out;
}

/** Runs one audience sync row end to end and records the counts. */
export async function runAudienceSync(tx: Tx, syncId: string): Promise<{ status: 'succeeded' | 'failed'; uploaded: number; matched: number } | null> {
  const [s] = await rows<{ id: string; segmentId: string; platform: AdPlatform; externalId: string | null; name: string }>(tx, sql`
    select a.id, a.segment_id as "segmentId", a.platform, a.external_audience_id as "externalId", g.name
    from audience_syncs a join segments g on g.id = a.segment_id where a.id = ${syncId} for update of a`);
  if (!s) return null;
  await tx.execute(sql`update audience_syncs set status = 'running', updated_at = now() where id = ${syncId}`);
  const built = await buildAudience(tx, s.segmentId);
  const name = `Pranjal OS: ${s.name}`;
  const res = s.platform === 'meta' ? await metaCapi.uploadAudience(name, s.externalId, built.meta) : await googleAds.uploadCustomerMatch(name, s.externalId, built.google);
  const status = res.ok ? 'succeeded' : 'failed';
  await tx.execute(sql`
    update audience_syncs set status = ${status}, external_audience_id = coalesce(nullif(${res.externalAudienceId}, ''), external_audience_id),
      uploaded_count = ${res.uploaded}, matched_count = ${res.matched}, last_synced_at = ${res.ok ? sql`now()` : sql`last_synced_at`},
      error = ${res.ok ? (built.skippedNoConsent ? `${built.skippedNoConsent} skipped without ads consent` : null) : (res.error ?? 'Upload failed')}, updated_at = now()
    where id = ${syncId}`);
  return { status, uploaded: res.uploaded, matched: res.matched };
}
