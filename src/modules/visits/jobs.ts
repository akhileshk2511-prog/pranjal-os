// Worker side of visits, run from reminder.tick every minute:
//   client WhatsApp at 24 h and 2 h, agent heads-up at 2 h, and the missed-visit alert 30 min after start with no
//   check-in (to the agent and their manager). Reminders are claimed atomically so two workers never double send.
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { notify } from '@/modules/tasks/notify';
import { recordActivity } from '@/modules/timeline/write';
import { sendClientWhatsApp } from './messaging';
import { slotLabel, timeLabel } from './slots';

type Due = {
  id: string;
  organisation_id: string;
  entity_type: 'visit' | 'visit_missed';
  entity_id: string;
  user_id: string | null;
  contact_id: string | null;
  channel: string;
  code: string | null;
  status: string | null;
  start: string | null;
  check_in_at: string | null;
  agent_user_id: string | null;
  agent_name: string | null;
  manager_id: string | null;
  lead_id: string | null;
  client_name: string | null;
  place: string | null;
};

const ACTIVE = new Set(['scheduled', 'confirmed', 'requested']);

export async function visitReminderTick(now = new Date()): Promise<{ sent: number; missed: number; skipped: number }> {
  const rows = (await ownerDb().execute<Due>(sql`
    with due as (
      select id from reminders
      where status = 'pending' and send_at <= ${now.toISOString()}::timestamptz and entity_type in ('visit','visit_missed') and deleted_at is null
      order by send_at limit 200 for update skip locked
    ), upd as (
      update reminders r set status = 'sent', sent_at = now() from due where r.id = due.id
      returning r.id, r.organisation_id, r.entity_type, r.entity_id, r.user_id, r.contact_id, r.channel
    )
    select upd.*, v.code, v.status, v.scheduled_start as start, v.check_in_at, v.agent_user_id, u.full_name as agent_name, u.manager_id,
      v.lead_id, c.full_name as client_name,
      (select l.title from visit_listings vl join listings l on l.id = vl.listing_id where vl.visit_id = v.id order by vl.sequence limit 1) as place
    from upd join visits v on v.id = upd.entity_id
    left join users u on u.id = v.agent_user_id left join contacts c on c.id = v.contact_id`)) as unknown as Due[];
  let sent = 0;
  let missed = 0;
  let skipped = 0;
  for (const r of rows) {
    const start = r.start ? new Date(r.start) : null;
    if (!start || !r.status) {
      skipped++;
      continue;
    }
    if (r.entity_type === 'visit_missed') {
      if (!ACTIVE.has(r.status) || r.check_in_at) {
        skipped++;
        continue;
      }
      missed++;
      const recipients = [r.agent_user_id, r.manager_id].filter((x, i, a): x is string => !!x && a.indexOf(x) === i);
      await withOrg({ orgId: r.organisation_id }, async (tx) => {
        for (const userId of recipients) {
          await notify(tx, {
            orgId: r.organisation_id,
            userId,
            type: 'visit.missed',
            title: `No check-in for ${r.code}`,
            body: `${r.client_name ?? 'Client'} was due at ${timeLabel(start)}${userId === r.manager_id && r.agent_name ? ` with ${r.agent_name}` : ''}. Check in, reschedule or mark no-show.`,
            url: `/app/visits/${r.entity_id}`,
            entityType: 'visit',
            entityId: r.entity_id,
            tone: 'warning',
            channels: ['in_app', 'push'],
          });
        }
      });
      continue;
    }
    if (!ACTIVE.has(r.status)) {
      skipped++;
      continue;
    }
    const when = slotLabel(start, now);
    if (r.channel === 'whatsapp' && r.contact_id) {
      const first = (r.client_name ?? '').split(' ')[0] ?? '';
      const text = `Hi ${first}, a reminder of your property visit ${when}${r.place ? ` at ${r.place}` : ''} with ${r.agent_name ?? 'Pranjal Properties'}. Reply here if you need to change it.`;
      await sendClientWhatsApp({ orgId: r.organisation_id, contactId: r.contact_id, text });
      if (r.lead_id) {
        await withOrg({ orgId: r.organisation_id }, (tx) =>
          recordActivity(tx, {
            orgId: r.organisation_id, type: 'whatsapp', subjectType: 'lead', subjectId: r.lead_id!, leadId: r.lead_id, contactId: r.contact_id,
            title: `Visit reminder sent for ${when}`, body: text, meta: { visitId: r.entity_id, auto: true, mock: true }, refTable: 'visits', refId: r.entity_id, touchLead: false,
          }),
        );
      }
      sent++;
    } else if (r.user_id) {
      await withOrg({ orgId: r.organisation_id }, (tx) =>
        notify(tx, {
          orgId: r.organisation_id,
          userId: r.user_id!,
          type: 'visit.reminder',
          title: `Visit ${when}: ${r.client_name ?? r.code}`,
          body: r.place ? `First stop: ${r.place}` : null,
          url: `/app/visits/${r.entity_id}`,
          entityType: 'visit',
          entityId: r.entity_id,
          channels: ['in_app', 'push'],
        }),
      );
      sent++;
    }
  }
  return { sent, missed, skipped };
}
