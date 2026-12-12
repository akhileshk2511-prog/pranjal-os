// Segment definition to SQL over `leads l join contacts c`. No server-only import, so the seed can use it too.
import { sql, type SQL } from 'drizzle-orm';
import { pgArray } from '@/modules/outbound/sql';
import { cleanDefinition, type SegmentDefinition, type SegmentRule } from './definition';

function ruleSql(r: SegmentRule): SQL {
  if ('values' in r) {
    const col = r.field === 'intent' ? sql`l.intent::text` : r.field === 'status' ? sql`l.status::text` : sql`l.temperature::text`;
    return sql`${col} = any(${pgArray(r.values)}::text[])`;
  }
  if ('ids' in r) {
    const ids = sql`${pgArray(r.ids)}::uuid[]`;
    switch (r.field) {
      case 'stage':
        return sql`l.stage_id = any(${ids})`;
      case 'source':
        return sql`l.source_id = any(${ids})`;
      case 'area':
        return sql`l.micro_market_ids && ${ids}`;
      case 'owner':
        return sql`l.owner_user_id = any(${ids})`;
      default:
        return sql`exists (select 1 from taggings t where t.tag_id = any(${ids}) and ((t.entity_type = 'lead' and t.entity_id = l.id) or (t.entity_type = 'contact' and t.entity_id = l.contact_id)))`;
    }
  }
  if (typeof r.value === 'boolean') {
    const yes = r.value;
    switch (r.field) {
      case 'nri':
        return yes ? sql`l.is_nri` : sql`not l.is_nri`;
      case 'has_email':
        return yes ? sql`c.primary_email is not null` : sql`c.primary_email is null`;
      case 'has_whatsapp':
        return yes ? sql`coalesce(c.whatsapp_phone, c.primary_phone) is not null` : sql`coalesce(c.whatsapp_phone, c.primary_phone) is null`;
      default: {
        const granted = sql`(select cc.status from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'marketing' order by cc.captured_at desc limit 1) = 'granted'`;
        return yes ? granted : sql`not coalesce(${granted}, false)`;
      }
    }
  }
  const v = r.value;
  switch (r.field) {
    case 'budget_at_most':
      return sql`coalesce(l.budget_max_paise, l.rent_max_paise) <= ${Math.round(v * 100)}`;
    case 'budget_at_least':
      return sql`coalesce(l.budget_max_paise, l.rent_max_paise) >= ${Math.round(v * 100)}`;
    case 'score_at_least':
      return sql`l.score >= ${Math.round(v)}`;
    case 'score_at_most':
      return sql`l.score <= ${Math.round(v)}`;
    case 'created_within_days':
      return sql`l.created_at >= now() - make_interval(days => ${Math.round(v)})`;
    default:
      return sql`coalesce(l.last_activity_at, l.created_at) < now() - make_interval(days => ${Math.round(v)})`;
  }
}

/** WHERE clause over `leads l join contacts c`. RLS scopes the org. */
export function whereFor(d: SegmentDefinition): SQL {
  const def = cleanDefinition(d);
  const base = sql`l.deleted_at is null and c.deleted_at is null`;
  if (!def.rules.length) return base;
  const parts = def.rules.map(ruleSql);
  return sql`${base} and (${sql.join(parts, def.match === 'all' ? sql` and ` : sql` or `)})`;
}

