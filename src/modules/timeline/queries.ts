// Timeline reads. Keyset pagination on (occurred_at, id), newest first. Pinned items come with the first page.
import 'server-only';
import { and, desc, eq, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { activities, users } from '@/db/schema';
import { decodeCursor, encodeCursor, typesFor } from './service';
import type { TimelineFilter, TimelineItem, TimelinePage, TimelineSubject } from './types';

export const PAGE_SIZE = 30;

function subjectWhere(subject: TimelineSubject): SQL {
  switch (subject.type) {
    case 'lead':
      return eq(activities.leadId, subject.id);
    case 'contact':
      return eq(activities.contactId, subject.id);
    case 'listing':
      return eq(activities.listingId, subject.id);
  }
}

const cols = {
  id: activities.id,
  type: activities.type,
  title: activities.title,
  body: activities.body,
  meta: activities.meta,
  occurredAt: activities.occurredAt,
  isPinned: activities.isPinned,
  actorUserId: activities.actorUserId,
  actorName: users.fullName,
  leadId: activities.leadId,
  refTable: activities.refTable,
  refId: activities.refId,
};

type Row = { [K in keyof typeof cols]: unknown } & { occurredAt: Date; meta: Record<string, unknown> };

export function toItem(r: Row): TimelineItem {
  return {
    id: r.id as string,
    type: r.type as TimelineItem['type'],
    title: r.title as string,
    body: (r.body as string | null) ?? null,
    meta: r.meta ?? {},
    occurredAt: r.occurredAt.toISOString(),
    isPinned: Boolean(r.isPinned),
    actorUserId: (r.actorUserId as string | null) ?? null,
    actorName: (r.actorName as string | null) ?? null,
    leadId: (r.leadId as string | null) ?? null,
    refTable: (r.refTable as string | null) ?? null,
    refId: (r.refId as string | null) ?? null,
  };
}

export async function listTimeline(
  tx: Tx,
  subject: TimelineSubject,
  filter: TimelineFilter,
  cursor: string | null,
  limit = PAGE_SIZE,
): Promise<TimelinePage> {
  const types = typesFor(filter);
  const c = decodeCursor(cursor);
  const where = and(
    subjectWhere(subject),
    isNull(activities.deletedAt),
    types ? inArray(activities.type, types) : undefined,
    c ? or(lt(activities.occurredAt, c.at), and(eq(activities.occurredAt, c.at), lt(activities.id, c.id))) : undefined,
  );
  const rows = (await tx
    .select(cols)
    .from(activities)
    .leftJoin(users, eq(users.id, activities.actorUserId))
    .where(where)
    .orderBy(desc(activities.occurredAt), desc(activities.id))
    .limit(limit + 1)) as Row[];
  const items = rows.slice(0, limit).map(toItem);
  const nextCursor = rows.length > limit ? encodeCursor(items[items.length - 1]!) : null;

  let pinned: TimelineItem[] = [];
  if (!c) {
    const p = (await tx
      .select(cols)
      .from(activities)
      .leftJoin(users, eq(users.id, activities.actorUserId))
      .where(and(subjectWhere(subject), isNull(activities.deletedAt), eq(activities.isPinned, true)))
      .orderBy(desc(activities.occurredAt))
      .limit(5)) as Row[];
    pinned = p.map(toItem);
  }
  return { items, pinned, nextCursor };
}

export async function getActivityItem(tx: Tx, id: string): Promise<TimelineItem | null> {
  const [r] = (await tx
    .select(cols)
    .from(activities)
    .leftJoin(users, eq(users.id, activities.actorUserId))
    .where(eq(activities.id, id))
    .limit(1)) as Row[];
  return r ? toItem(r) : null;
}

/** Count of non-system activities in the last N days for a lead (used by scoring). */
export function recentActivityCountSql(leadId: string, days: number): SQL {
  return sql`(select count(*)::int from activities a where a.lead_id = ${leadId} and a.deleted_at is null
    and a.type not in ('system','field_change','assignment','ai') and a.occurred_at > now() - make_interval(days => ${days}))`;
}
