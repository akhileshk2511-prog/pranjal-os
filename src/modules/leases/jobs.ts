// Worker side of leases, run daily by the lease.renewal cron (07:30 IST) and callable with any clock for tests.
//   1. Moves renewal status forward at 90, 60 and 30 days before the end date, and for each step creates a task for the
//      lease's agent, sends an in-app alert (the manager is copied at 30 days) and writes it on the lease timeline.
//   2. Marks running leases whose end date has passed as expired.
// Idempotent: a lease only moves forward, so re-running the same day does nothing.
import { and, eq, inArray, sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { leases, tasks } from '@/db/schema';
import { formatDate, formatINR } from '@/lib/format';
import { notify } from '@/modules/tasks/notify';
import { recordActivity } from '@/modules/timeline/write';
import { istInstant, istParts } from '@/modules/visits/slots';
import { daysBetween, nextRenewalStatus, renewalDraft, type LeaseStatus, type RenewalStatus } from './service';

type Candidate = {
  id: string;
  organisation_id: string;
  code: string;
  status: LeaseStatus;
  renewal_status: RenewalStatus;
  start_date: string;
  end_date: string;
  rent_paise_monthly: string | number;
  deposit_paise: string | number;
  escalation_percent: string | number | null;
  escalation_every_months: number | null;
  listing_id: string | null;
  agent_user_id: string | null;
  manager_id: string | null;
  licensee: string | null;
  place: string | null;
};

const STEP_DAYS: Record<string, number> = { due_90: 90, due_60: 60, due_30: 30 };

export function istDate(now: Date): string {
  const p = istParts(now);
  return `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export async function leaseRenewalTick(now = new Date(), opts: { orgId?: string; leaseIds?: string[] } = {}): Promise<{ moved: number; expired: number; tasks: number }> {
  const today = istDate(now);
  const horizon = istDate(new Date(now.getTime() + 91 * 86_400_000));
  const rows = (await ownerDb().execute<Candidate>(sql`
    select ls.id, ls.organisation_id, ls.code, ls.status, ls.renewal_status, ls.start_date::text as start_date, ls.end_date::text as end_date,
      ls.rent_paise_monthly, ls.deposit_paise, ls.escalation_percent, ls.escalation_every_months, ls.listing_id, ls.agent_user_id, u.manager_id,
      (select c.full_name from lease_parties lp join contacts c on c.id = lp.contact_id where lp.lease_id = ls.id and lp.role = 'licensee' and lp.deleted_at is null order by lp.is_primary desc limit 1) as licensee,
      coalesce(b.name, l.title) as place
    from leases ls
    join properties p on p.id = ls.property_id
    left join buildings b on b.id = p.building_id
    left join listings l on l.id = ls.listing_id
    left join users u on u.id = ls.agent_user_id
    where ls.deleted_at is null and ls.status in ('active','notice_period')
      and ls.renewal_status in ('not_due','due_90','due_60')
      and ls.end_date <= ${horizon}::date and ls.end_date >= ${today}::date
      ${opts.orgId ? sql`and ls.organisation_id = ${opts.orgId}` : sql``}
      ${opts.leaseIds ? sql`and ls.id = any(${`{${opts.leaseIds.join(',')}}`}::uuid[])` : sql``}
    order by ls.end_date
    limit 2000`)) as unknown as Candidate[];

  let moved = 0;
  let taskCount = 0;
  for (const r of rows) {
    const next = nextRenewalStatus({ status: r.status, renewalStatus: r.renewal_status, endDate: r.end_date }, today);
    if (!next || next === 'not_due') continue;
    const left = daysBetween(today, r.end_date);
    const draft = renewalDraft({
      startDate: r.start_date,
      endDate: r.end_date,
      rentPaiseMonthly: Number(r.rent_paise_monthly),
      depositPaise: Number(r.deposit_paise),
      escalationPercent: r.escalation_percent == null ? null : Number(r.escalation_percent),
      escalationEveryMonths: r.escalation_every_months,
    });
    const did = await withOrg({ orgId: r.organisation_id }, async (tx) => {
      // Guarded update: only one worker moves a lease to a given step.
      const upd = await tx
        .update(leases)
        .set({ renewalStatus: next })
        .where(and(eq(leases.id, r.id), eq(leases.renewalStatus, r.renewal_status), inArray(leases.status, ['active', 'notice_period'])))
        .returning({ id: leases.id });
      if (!upd.length) return false;
      const who = r.licensee ?? 'the tenant';
      const title = `Renewal: ${r.code} ends in ${left} days`;
      const body = `${who}${r.place ? `, ${r.place}` : ''}. Ends ${formatDate(r.end_date)}. Suggested renewal rent ${formatINR(draft.rentPaiseMonthly)} a month (${draft.increasePercent}% up).`;
      if (r.agent_user_id) {
        const [y, m, d] = today.split('-').map(Number) as [number, number, number];
        await tx.insert(tasks).values({
          organisationId: r.organisation_id,
          type: 'follow_up',
          title: next === 'due_30' ? `Close the renewal for ${r.code} (30 days left)` : `Talk to ${who} about renewing ${r.code}`,
          description: body,
          assigneeId: r.agent_user_id,
          leaseId: r.id,
          listingId: r.listing_id,
          dueAt: istInstant(y, m - 1, d + 2, 11),
          priority: next === 'due_30' ? 'high' : 'normal',
          source: `lease_renewal_${STEP_DAYS[next]}`,
        });
        await notify(tx, {
          orgId: r.organisation_id, userId: r.agent_user_id, type: 'lease.renewal', title, body, url: `/app/leases/${r.id}`,
          entityType: 'lease', entityId: r.id, tone: next === 'due_30' ? 'warning' : 'info', channels: ['in_app', 'push'],
        });
      }
      if (next === 'due_30' && r.manager_id && r.manager_id !== r.agent_user_id) {
        await notify(tx, {
          orgId: r.organisation_id, userId: r.manager_id, type: 'lease.renewal', title, body, url: `/app/leases/${r.id}`,
          entityType: 'lease', entityId: r.id, tone: 'warning', channels: ['in_app'],
        });
      }
      await recordActivity(tx, {
        orgId: r.organisation_id, type: 'lease_event', subjectType: 'lease', subjectId: r.id, listingId: r.listing_id,
        title: `Renewal reminder: ${STEP_DAYS[next]} days to go`, body, meta: { auto: true, step: next }, refTable: 'leases', refId: r.id,
      });
      return true;
    });
    if (did) {
      moved++;
      if (r.agent_user_id) taskCount++;
    }
  }

  const expired = (await ownerDb().execute<{ id: string }>(sql`
    update leases set status = 'expired', updated_at = now()
    where deleted_at is null and status in ('active','notice_period') and end_date < ${today}::date
      ${opts.orgId ? sql`and organisation_id = ${opts.orgId}` : sql``}
      ${opts.leaseIds ? sql`and id = any(${`{${opts.leaseIds.join(',')}}`}::uuid[])` : sql``}
    returning id`)) as unknown as { id: string }[];

  return { moved, expired: expired.length, tasks: taskCount };
}
