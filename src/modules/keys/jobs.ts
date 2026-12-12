// Worker side of the key register, run from reminder.tick every minute: one alert per overdue checkout,
// to the holder (or whoever checked it out) and to the front desk of the branch.
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { notify } from '@/modules/tasks/notify';
import { dueLabel } from './service';

type Due = {
  id: string; organisation_id: string; tag_number: string | null; label: string; due_back_at: string;
  holder_user_id: string | null; moved_by: string | null; holder: string | null; building: string | null;
};

export async function keysOverdueTick(now = new Date()): Promise<{ alerted: number }> {
  // Overdue keys with no key_overdue alert since they went out (the movement that set the due time).
  const rows = (await ownerDb().execute<Due>(sql`
    select k.id, k.organisation_id, k.tag_number, k.label, k.due_back_at, k.holder_user_id,
      lm.created_by as moved_by, coalesce(hu.full_name, hc.full_name) as holder, b.name as building
    from property_keys k
    join lateral (select created_by, occurred_at from key_movements where key_id = k.id order by occurred_at desc limit 1) lm on true
    join properties p on p.id = k.property_id
    left join buildings b on b.id = p.building_id
    left join users hu on hu.id = k.holder_user_id
    left join contacts hc on hc.id = k.holder_contact_id
    where k.deleted_at is null and k.status = 'checked_out' and k.due_back_at < ${now.toISOString()}::timestamptz
      and not exists (
        select 1 from notifications n where n.entity_type = 'property_key' and n.entity_id = k.id and n.type = 'key_overdue' and n.created_at >= lm.occurred_at
      )
    limit 200`)) as unknown as Due[];
  let alerted = 0;
  for (const r of rows) {
    const to = new Set([r.holder_user_id, r.moved_by].filter((x): x is string => !!x));
    if (!to.size) continue;
    const what = `${r.tag_number ?? 'Key'}${r.building ? `, ${r.building}` : ''}`;
    await withOrg({ orgId: r.organisation_id }, async (tx) => {
      for (const userId of to) {
        await notify(tx, {
          orgId: r.organisation_id, userId, type: 'key_overdue', tone: 'warning',
          title: `Key overdue: ${what}`,
          body: `${r.holder ? `${r.holder} has it. ` : ''}${dueLabel(r.due_back_at, now)}. Bring it back or extend the due time.`,
          url: '/app/keys?f=overdue', entityType: 'property_key', entityId: r.id,
        });
      }
    });
    alerted++;
  }
  return { alerted };
}
