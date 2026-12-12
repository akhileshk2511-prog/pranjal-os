// Shared SQL for property labels and pickers, used by inspections, keys and maintenance.
// Expects the property aliased as p, its building as b (left join) and micro-market as mm.
import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';

export const PROPERTY_LABEL = sql.raw(`concat_ws(', ',
  case when p.bhk is not null then trim(trailing '.' from trim(trailing '0' from p.bhk::text)) || ' BHK' else replace(p.property_type::text, '_', ' ') end,
  coalesce(b.name, mm.name),
  case when p.wing is not null then 'Wing ' || p.wing end,
  case when p.floor_number is not null then 'Floor ' || p.floor_number end)`);

export const PROPERTY_JOINS = sql.raw(`join properties p on p.id = x.property_id
  left join buildings b on b.id = p.building_id
  join micro_markets mm on mm.id = p.micro_market_id`);

export type PropertyOption = {
  id: string;
  label: string;
  leaseId: string | null;
  leaseCode: string | null;
};

/** Properties for pickers: rental stock first (has a lease or a rent listing), capped for speed. */
export async function propertyOptions(tx: Tx, limit = 300): Promise<PropertyOption[]> {
  return (await tx.execute<PropertyOption>(sql`
    select p.id, ${PROPERTY_LABEL} as label, l.id as "leaseId", l.code as "leaseCode"
    from properties p
    left join buildings b on b.id = p.building_id
    join micro_markets mm on mm.id = p.micro_market_id
    left join lateral (
      select id, code from leases where property_id = p.id and deleted_at is null
      order by (status::text = 'active') desc, start_date desc limit 1
    ) l on true
    where p.deleted_at is null
    order by (l.id is not null) desc, b.name nulls last, p.wing nulls last, p.floor_number nulls last
    limit ${limit}`)) as unknown as PropertyOption[];
}
