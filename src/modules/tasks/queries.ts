import 'server-only';
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { contacts, leads, tasks, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { scopeWhere } from '@/lib/rbac';

export interface TaskRow {
  id: string;
  type: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  completedAt: string | null;
  recurrenceRule: string | null;
  assigneeId: string;
  assigneeName: string;
  leadId: string | null;
  leadCode: string | null;
  contactName: string | null;
  contactPhone: string | null;
  source: string | null;
}

async function select(tx: Tx, where: SQL | undefined, limit = 500): Promise<TaskRow[]> {
  const rows = await tx
    .select({
      id: tasks.id,
      type: tasks.type,
      title: tasks.title,
      description: tasks.description,
      status: tasks.status,
      priority: tasks.priority,
      dueAt: tasks.dueAt,
      completedAt: tasks.completedAt,
      recurrenceRule: tasks.recurrenceRule,
      assigneeId: tasks.assigneeId,
      assigneeName: users.fullName,
      leadId: tasks.leadId,
      leadCode: leads.code,
      contactName: contacts.fullName,
      contactPhone: contacts.phoneNormalized,
      source: tasks.source,
    })
    .from(tasks)
    .innerJoin(users, eq(users.id, tasks.assigneeId))
    .leftJoin(leads, eq(leads.id, tasks.leadId))
    .leftJoin(contacts, eq(contacts.id, sql`coalesce(${tasks.contactId}, ${leads.contactId})`))
    .where(and(isNull(tasks.deletedAt), where))
    .orderBy(sql`${tasks.dueAt} asc nulls last`, asc(tasks.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    dueAt: r.dueAt ? r.dueAt.toISOString() : null,
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
  }));
}

/** Open tasks plus the last 2 days of completed ones, for the tasks page. `who` = mine or team. */
export async function listTasks(session: Session, who: 'mine' | 'team' = 'mine'): Promise<TaskRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => {
    const scope = who === 'mine' ? eq(tasks.assigneeId, session.userId) : scopeWhere(session, 'tasks', 'view', tasks.assigneeId);
    const live = or(inArray(tasks.status, ['open', 'snoozed']), sql`${tasks.completedAt} > now() - interval '2 days'`);
    return select(tx, and(scope, live));
  });
}

export async function tasksForLead(session: Session, leadId: string): Promise<TaskRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) =>
    select(tx, and(eq(tasks.leadId, leadId), scopeWhere(session, 'tasks', 'view', tasks.assigneeId)), 100),
  );
}

export interface MyDaySummary {
  overdue: number;
  today: number;
  tomorrow: number;
  doneToday: number;
  next: TaskRow[];
}

export async function myDaySummary(session: Session): Promise<MyDaySummary> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [c] = await tx.execute<{ overdue: number; today: number; tomorrow: number; done_today: number }>(sql`
      with b as (select (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as d0)
      select
        count(*) filter (where status in ('open','snoozed') and due_at < now())::int as overdue,
        count(*) filter (where status in ('open','snoozed') and due_at >= now() and due_at < b.d0 + interval '1 day')::int as today,
        count(*) filter (where status in ('open','snoozed') and due_at >= b.d0 + interval '1 day' and due_at < b.d0 + interval '2 day')::int as tomorrow,
        count(*) filter (where status = 'done' and completed_at >= b.d0)::int as done_today
      from tasks, b where assignee_id = ${session.userId} and deleted_at is null`);
    const next = await select(tx, and(eq(tasks.assigneeId, session.userId), inArray(tasks.status, ['open', 'snoozed'])), 5);
    return { overdue: Number(c?.overdue ?? 0), today: Number(c?.today ?? 0), tomorrow: Number(c?.tomorrow ?? 0), doneToday: Number(c?.done_today ?? 0), next };
  });
}

export async function assignableUsers(session: Session): Promise<{ id: string; name: string }[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({ id: users.id, name: users.fullName })
      .from(users)
      .where(and(isNull(users.deletedAt), eq(users.isActive, true), scopeWhere(session, 'tasks', 'create', users.id)))
      .orderBy(asc(users.fullName));
    return rows;
  });
}
