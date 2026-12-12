// Resolve a broadcast audience to (contact, lead) pairs. One row per contact; the newest open lead wins.
import 'server-only';
import { sql } from 'drizzle-orm';
import { pgArray } from '@/modules/outbound/sql';
import type { Tx } from '@/db/client';
import type { Audience } from './schema';
import { refreshIfDynamic } from '@/modules/segments/service';

export interface AudienceMember {
  contactId: string;
  leadId: string | null;
}

export const AUDIENCE_CAP = 5000;

export async function resolveAudience(tx: Tx, a: Audience): Promise<AudienceMember[]> {
  let rows: { contact_id: string; lead_id: string | null }[];
  if (a.kind === 'contacts') {
    rows = await tx.execute(sql`
      select c.id as contact_id,
        (select l.id from leads l where l.contact_id = c.id and l.deleted_at is null order by (l.status in ('new','open')) desc, l.created_at desc limit 1) as lead_id
      from contacts c where c.id = any(${pgArray(a.contactIds)}::uuid[]) and c.deleted_at is null limit ${AUDIENCE_CAP}`);
  } else if (a.kind === 'tag') {
    rows = await tx.execute(sql`
      with tagged as (
        select t.entity_id as contact_id from taggings t where t.tag_id = any(${pgArray(a.tagIds)}::uuid[]) and t.entity_type = 'contact'
        union
        select l.contact_id from taggings t join leads l on l.id = t.entity_id where t.tag_id = any(${pgArray(a.tagIds)}::uuid[]) and t.entity_type = 'lead'
      )
      select c.id as contact_id,
        (select l.id from leads l where l.contact_id = c.id and l.deleted_at is null order by (l.status in ('new','open')) desc, l.created_at desc limit 1) as lead_id
      from contacts c join tagged on tagged.contact_id = c.id where c.deleted_at is null limit ${AUDIENCE_CAP}`);
  } else if (a.kind === 'segment') {
    await refreshIfDynamic(tx, a.segmentId); // M11: saved segments are re-evaluated at send time
    rows = await tx.execute(sql`
      select m.contact_id, m.lead_id from segment_members m join contacts c on c.id = m.contact_id
      where m.segment_id = ${a.segmentId} and m.deleted_at is null and c.deleted_at is null limit ${AUDIENCE_CAP}`);
  } else {
    const conds = [sql`l.deleted_at is null`];
    if (a.openOnly) conds.push(sql`l.status in ('new', 'open')`);
    if (a.intents.length) conds.push(sql`l.intent::text = any(${pgArray(a.intents)}::text[])`);
    if (a.stageIds.length) conds.push(sql`l.stage_id = any(${pgArray(a.stageIds)}::uuid[])`);
    if (a.microMarketIds.length) conds.push(sql`l.micro_market_ids && ${pgArray(a.microMarketIds)}::uuid[]`);
    rows = await tx.execute(sql`
      select distinct on (l.contact_id) l.contact_id, l.id as lead_id
      from leads l join contacts c on c.id = l.contact_id and c.deleted_at is null
      where ${sql.join(conds, sql` and `)}
      order by l.contact_id, l.created_at desc limit ${AUDIENCE_CAP}`);
  }
  return rows.map((r) => ({ contactId: r.contact_id, leadId: r.lead_id }));
}

export function describeAudience(a: Audience, names: { tags?: string[]; segment?: string } = {}): string {
  if (a.kind === 'contacts') return `${a.contactIds.length} picked contacts`;
  if (a.kind === 'tag') return `Tagged ${names.tags?.join(', ') ?? `${a.tagIds.length} tags`}`;
  if (a.kind === 'segment') return `Segment ${names.segment ?? ''}`.trim();
  const parts = [a.openOnly ? 'Open leads' : 'All leads'];
  if (a.intents.length) parts.push(`intent ${a.intents.join(', ')}`);
  if (a.stageIds.length) parts.push(`${a.stageIds.length} stages`);
  if (a.microMarketIds.length) parts.push(`${a.microMarketIds.length} areas`);
  return parts.join(', ');
}
