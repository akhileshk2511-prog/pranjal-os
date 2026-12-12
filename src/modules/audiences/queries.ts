import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';

export interface AudienceSegmentRow {
  id: string;
  name: string;
  members: number;
  /** Members with an ads opt-in (ads_matching, or marketing without an ads withdrawal). */
  consented: number;
  syncs: { id: string; platform: 'meta' | 'google'; status: string; uploaded: number | null; matched: number | null; lastSyncedAt: string | null; error: string | null }[];
}

export async function listAudienceSegments(s: Session): Promise<AudienceSegmentRow[]> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const segs = (await tx.execute(sql`
      with latest as (
        select distinct on (contact_id, purpose) contact_id, purpose, status from contact_consents
        where purpose in ('ads_matching', 'marketing') order by contact_id, purpose, captured_at desc)
      select g.id, g.name, count(m.id)::int as members,
        count(m.id) filter (where not c.do_not_contact
          and coalesce(a.status::text, '') <> 'withdrawn' and coalesce(k.status::text, '') <> 'withdrawn'
          and (a.status = 'granted' or k.status = 'granted'))::int as consented
      from segments g left join segment_members m on m.segment_id = g.id left join contacts c on c.id = m.contact_id
        left join latest a on a.contact_id = c.id and a.purpose = 'ads_matching' left join latest k on k.contact_id = c.id and k.purpose = 'marketing'
      where g.deleted_at is null group by g.id order by g.name`)) as unknown as Omit<AudienceSegmentRow, 'syncs'>[];
    const syncs = (await tx.execute(sql`
      select id, segment_id as "segmentId", platform, status, uploaded_count as uploaded, matched_count as matched, last_synced_at as "lastSyncedAt", error
      from audience_syncs where deleted_at is null`)) as unknown as (AudienceSegmentRow['syncs'][number] & { segmentId: string })[];
    return segs.map((g) => ({
      ...g,
      syncs: syncs.filter((x) => x.segmentId === g.id).map((x) => ({ id: x.id, platform: x.platform, status: x.status, uploaded: x.uploaded, matched: x.matched, error: x.error, lastSyncedAt: x.lastSyncedAt ? new Date(x.lastSyncedAt).toISOString() : null })),
    }));
  });
}
