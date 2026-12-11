'use server';
// Timeline reads and writes for client components.
import { after } from 'next/server';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { activities, notifications, users } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { publish, toastUser, topics } from '@/lib/realtime/server';
import { resolveLead } from '@/modules/leads/detail/access';
import { enqueueLeadScore } from '@/modules/scoring/jobs';
import { getActivityItem, listTimeline } from './queries';
import { parseMentions } from './service';
import { ACTIVITY_PINNED_EVENT, type TimelineFilter, type TimelinePage } from './types';
import { publishActivity, recordActivity } from './write';

const subjectInput = z.object({ type: z.enum(['lead', 'contact', 'listing']), id: z.string().uuid() });
const filterInput = z.enum(['all', 'calls', 'messages', 'notes', 'tasks', 'visits', 'system']);

const MODULE_FOR = { lead: 'leads', contact: 'contacts', listing: 'listings' } as const;

export async function fetchTimeline(raw: { subject: { type: 'lead' | 'contact' | 'listing'; id: string }; filter?: TimelineFilter; cursor?: string | null }): Promise<TimelinePage> {
  const session = await requireSession();
  const subject = subjectInput.parse(raw.subject);
  const filter = filterInput.parse(raw.filter ?? 'all');
  if (!can(session, MODULE_FOR[subject.type], 'view')) return { items: [], pinned: [], nextCursor: null };
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    if (subject.type === 'lead' && !(await resolveLead(tx, session, subject.id))) return { items: [], pinned: [], nextCursor: null };
    return listTimeline(tx, subject, filter, typeof raw.cursor === 'string' ? raw.cursor : null);
  });
}

/** Fetch one item (used when a realtime payload was truncated to its id). */
export async function fetchActivity(id: string, leadId: string) {
  const session = await requireSession();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(leadId)) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    if (!(await resolveLead(tx, session, leadId))) return null;
    const item = await getActivityItem(tx, id);
    return item && item.leadId === leadId ? item : null;
  });
}

export const addLeadNote = action(
  {
    module: 'leads',
    perm: 'create',
    input: z.object({
      leadId: z.string().uuid(),
      body: z.string().trim().min(1, 'Write something first').max(5000),
      clientId: z.string().max(64).optional(),
    }),
  },
  async ({ tx, session, input }) => {
    const lead = await resolveLead(tx, session, input.leadId);
    if (!lead) throw new ActionError('Lead not found');
    const team = await tx
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(and(eq(users.isActive, true), isNull(users.deletedAt)));
    const mentioned = parseMentions(input.body, team).filter((id) => id !== session.userId);
    const item = await recordActivity(tx, {
      orgId: session.orgId,
      type: 'note',
      subjectType: 'lead',
      subjectId: lead.id,
      leadId: lead.id,
      contactId: lead.contactId,
      actorUserId: session.userId,
      title: 'Note',
      body: input.body,
      meta: { mentions: mentioned, clientId: input.clientId ?? null },
    });
    if (mentioned.length) {
      await tx.insert(notifications).values(
        mentioned.map((userId) => ({
          organisationId: session.orgId,
          userId,
          type: 'mention',
          title: `${session.fullName} mentioned you`,
          body: input.body.slice(0, 200),
          entityType: 'lead',
          entityId: lead.id,
          url: `/app/leads/${lead.id}`,
          createdBy: session.userId,
        })),
      );
    }
    after(async () => {
      await publishActivity(session.orgId, item);
      for (const userId of mentioned) {
        await toastUser(userId, { title: `${session.fullName} mentioned you`, description: input.body.slice(0, 120) });
      }
      await enqueueLeadScore(session.orgId, lead.id).catch(() => {});
    });
    return item;
  },
);

export const setActivityPinned = action(
  {
    module: 'leads',
    perm: 'edit',
    input: z.object({ activityId: z.string().uuid(), leadId: z.string().uuid(), pinned: z.boolean() }),
  },
  async ({ tx, session, input }) => {
    const lead = await resolveLead(tx, session, input.leadId, 'edit');
    if (!lead) throw new ActionError('Lead not found');
    const [row] = await tx
      .update(activities)
      .set({ isPinned: input.pinned })
      .where(and(eq(activities.id, input.activityId), eq(activities.leadId, lead.id), inArray(activities.type, ['note', 'call', 'visit'])))
      .returning({ id: activities.id });
    if (!row) throw new ActionError('Only notes, calls and visits can be pinned');
    after(() => publish(topics.lead(lead.id), ACTIVITY_PINNED_EVENT, { id: row.id, pinned: input.pinned }));
    return { id: row.id, pinned: input.pinned };
  },
);
