// Write helpers any module can use to add a timeline entry and broadcast it after commit.
//   const item = await recordActivity(tx, { orgId, type: 'call', subjectType: 'lead', subjectId: leadId, leadId, ... });
//   after(() => publishActivity(orgId, item));   // from next/server, so it only fires after the transaction commits
// Event: topic `lead:{leadId}` (and `org:{orgId}:leads`), event 'activity.created', data: TimelineItem.
import 'server-only';
import { eq, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { activities, leads, users } from '@/db/schema';
import { publish, topics } from '@/lib/realtime/server';
import { TIMELINE_EVENT, type ActivityType, type TimelineItem } from './types';

export interface NewActivity {
  orgId: string;
  type: ActivityType;
  subjectType: 'lead' | 'contact' | 'listing' | 'deal' | 'lease';
  subjectId: string;
  leadId?: string | null;
  contactId?: string | null;
  listingId?: string | null;
  actorUserId?: string | null;
  title: string;
  body?: string | null;
  meta?: Record<string, unknown>;
  refTable?: string | null;
  refId?: string | null;
  occurredAt?: Date;
  isPinned?: boolean;
  /** Bump leads.last_activity_at (default true for non-system activity on a lead). */
  touchLead?: boolean;
}

export async function recordActivity(tx: Tx, a: NewActivity): Promise<TimelineItem> {
  const [row] = await tx
    .insert(activities)
    .values({
      organisationId: a.orgId,
      createdBy: a.actorUserId ?? null,
      type: a.type,
      subjectType: a.subjectType,
      subjectId: a.subjectId,
      leadId: a.leadId ?? null,
      contactId: a.contactId ?? null,
      listingId: a.listingId ?? null,
      actorUserId: a.actorUserId ?? null,
      title: a.title,
      body: a.body ?? null,
      meta: a.meta ?? {},
      refTable: a.refTable ?? null,
      refId: a.refId ?? null,
      occurredAt: a.occurredAt ?? new Date(),
      isPinned: a.isPinned ?? false,
    })
    .returning();
  const r = row!;
  const touch = a.touchLead ?? !['system', 'field_change', 'assignment', 'ai'].includes(a.type);
  if (a.leadId && touch) {
    const at = r.occurredAt.toISOString();
    await tx.update(leads).set({ lastActivityAt: sql`greatest(coalesce(${leads.lastActivityAt}, ${at}::timestamptz), ${at}::timestamptz)` }).where(eq(leads.id, a.leadId));
  }
  let actorName: string | null = null;
  if (r.actorUserId) {
    const [u] = await tx.select({ n: users.fullName }).from(users).where(eq(users.id, r.actorUserId)).limit(1);
    actorName = u?.n ?? null;
  }
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    body: r.body,
    meta: r.meta,
    occurredAt: r.occurredAt.toISOString(),
    isPinned: r.isPinned,
    actorUserId: r.actorUserId,
    actorName,
    leadId: r.leadId,
    refTable: r.refTable,
    refId: r.refId,
  };
}

/** Broadcast a new timeline item. Call after the transaction commits (next/server `after`). */
export async function publishActivity(orgId: string, item: TimelineItem): Promise<void> {
  if (item.leadId) {
    await publish(topics.lead(item.leadId), TIMELINE_EVENT, item);
    await publish(topics.orgLeads(orgId), TIMELINE_EVENT, { id: item.id, leadId: item.leadId, type: item.type, occurredAt: item.occurredAt });
  }
}
