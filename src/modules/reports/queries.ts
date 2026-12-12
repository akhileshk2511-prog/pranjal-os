// Read side for the reports screens: schedules list and the people a report can be sent to.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { scopeFor } from '@/lib/rbac';
import { REPORT_BY_KEY } from './catalog';
import { cadenceLabel, cronToCadence } from './range';
import { scopeSql, type ScopeSession } from './run';

export interface ScheduleRow {
  id: string;
  reportName: string;
  href: string;
  cadence: string;
  channels: string[];
  recipients: string[];
  isActive: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  mine: boolean;
}

export async function listSchedules(s: ScopeSession): Promise<ScheduleRow[]> {
  const all = scopeFor(s, 'reports', 'view') === 'all';
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select sc.id, r.name as "reportName", r.key, r.id as "reportId", sc.cron, sc.channels, sc.is_active as "isActive",
        sc.last_run_at::text as "lastRunAt", sc.next_run_at::text as "nextRunAt", sc.created_by as "createdBy",
        (select array_agg(u.full_name order by u.full_name) from users u where u.id = any(sc.recipient_user_ids)) as recipients
      from report_schedules sc join reports r on r.id = sc.report_id
      where sc.deleted_at is null and r.deleted_at is null ${all ? sql`` : sql`and sc.created_by = ${s.userId}`}
      order by sc.created_at desc`)) as unknown as {
      id: string; reportName: string; key: string | null; reportId: string; cron: string; channels: string[]; isActive: boolean;
      lastRunAt: string | null; nextRunAt: string | null; createdBy: string | null; recipients: string[] | null;
    }[];
    return rows.map((r) => {
      const c = cronToCadence(r.cron);
      return {
        id: r.id,
        reportName: r.key ? (REPORT_BY_KEY.get(r.key)?.name ?? r.reportName) : r.reportName,
        href: r.key ? `/app/reports/${r.key}` : `/app/reports/saved/${r.reportId}`,
        cadence: c ? cadenceLabel(c) : r.cron,
        channels: r.channels,
        recipients: r.recipients ?? [],
        isActive: r.isActive,
        lastRunAt: r.lastRunAt,
        nextRunAt: r.isActive ? r.nextRunAt : null,
        mine: r.createdBy === s.userId,
      };
    });
  });
}

/** People the caller may send a report to: active users inside their own report scope. */
export async function recipientOptions(s: ScopeSession): Promise<{ id: string; name: string; hasPhone: boolean }[]> {
  const scope = scopeFor(s, 'reports', 'view') ?? 'own';
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select u.id, u.full_name as name, (u.phone is not null) as "hasPhone" from users u
      where u.deleted_at is null and u.is_active and ${scopeSql(s, scope, 'u.id')} order by (u.id = ${s.userId}) desc, u.full_name`)) as unknown as { id: string; name: string; hasPhone: boolean }[];
    return [...rows];
  });
}
