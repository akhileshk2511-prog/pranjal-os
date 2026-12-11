// reminder.tick (every minute): send due task reminders. digest.daily (8:30 IST): one morning summary per agent.
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { notify } from '@/modules/tasks/notify';

type DueReminder = {
  id: string;
  organisation_id: string;
  user_id: string;
  entity_id: string;
  title: string | null;
  due_at: Date | string | null;
  lead_id: string | null;
};

export async function reminderTick(): Promise<number> {
  const db = ownerDb();
  // Claim atomically so two workers never send the same reminder.
  const rows = (await db.execute<DueReminder>(sql`
    with due as (
      select id from reminders
      where status = 'pending' and send_at <= now() and entity_type = 'task' and deleted_at is null
      order by send_at limit 200 for update skip locked
    ), upd as (
      update reminders r set status = 'sent', sent_at = now()
      from due where r.id = due.id
      returning r.id, r.organisation_id, r.user_id, r.entity_id
    )
    select upd.*, t.title, t.due_at, t.lead_id from upd left join tasks t on t.id = upd.entity_id`)) as unknown as DueReminder[];
  for (const r of rows) {
    if (!r.user_id) continue;
    const due = r.due_at ? new Date(r.due_at) : null;
    const mins = due ? Math.round((due.getTime() - Date.now()) / 60_000) : null;
    await withOrg({ orgId: r.organisation_id }, (tx) =>
      notify(tx, {
        orgId: r.organisation_id,
        userId: r.user_id,
        type: 'task.reminder',
        title: `Reminder: ${r.title ?? 'Task'}`,
        body: mins == null ? null : mins > 0 ? `Due in ${mins} min` : 'Due now',
        url: r.lead_id ? `/app/leads/${r.lead_id}` : '/app/tasks',
        entityType: 'task',
        entityId: r.entity_id,
        tone: 'info',
        channels: ['in_app', 'push'],
      }),
    );
  }
  return rows.length;
}

type DigestRow = {
  organisation_id: string;
  user_id: string;
  overdue: number;
  today: number;
  new_leads: number;
  breaches: number;
};

/** Morning digest per active user with anything to say. Push, email and WhatsApp are mocks (logged only). */
export async function digestDaily(): Promise<number> {
  const db = ownerDb();
  const rows = (await db.execute<DigestRow>(sql`
    with b as (select (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as d0)
    select u.organisation_id, u.id as user_id,
      (select count(*) from tasks t where t.assignee_id = u.id and t.deleted_at is null and t.status in ('open','snoozed') and t.due_at < b.d0)::int as overdue,
      (select count(*) from tasks t where t.assignee_id = u.id and t.deleted_at is null and t.status in ('open','snoozed') and t.due_at >= b.d0 and t.due_at < b.d0 + interval '1 day')::int as today,
      (select count(*) from leads l where l.owner_user_id = u.id and l.deleted_at is null and l.assigned_at >= b.d0 - interval '1 day')::int as new_leads,
      (select count(*) from leads l where l.owner_user_id = u.id and l.deleted_at is null and l.sla_breached and l.status in ('new','open'))::int as breaches
    from users u, b
    where u.deleted_at is null and u.is_active`)) as unknown as DigestRow[];
  let sent = 0;
  for (const r of rows) {
    if (!r.overdue && !r.today && !r.new_leads && !r.breaches) continue;
    const parts = [
      r.today ? `${r.today} due today` : null,
      r.overdue ? `${r.overdue} overdue` : null,
      r.new_leads ? `${r.new_leads} new leads since yesterday` : null,
      r.breaches ? `${r.breaches} leads past first-contact SLA` : null,
    ].filter(Boolean);
    await withOrg({ orgId: r.organisation_id }, (tx) =>
      notify(tx, {
        orgId: r.organisation_id,
        userId: r.user_id,
        type: 'digest.daily',
        title: 'Your day at a glance',
        body: parts.join(', '),
        url: '/app/tasks',
        channels: ['in_app', 'push', 'email', 'whatsapp'],
      }),
    );
    sent++;
  }
  return sent;
}
