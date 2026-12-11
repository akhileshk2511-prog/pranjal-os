'use server';
// Task actions: create, edit, complete (with undo and recurrence), snooze, delete (with undo).
import { and, eq, gt, isNull, lte } from 'drizzle-orm';
import { reminders, tasks } from '@/db/schema';
import type { Tx } from '@/db/client';
import { action } from '@/lib/action';
import { completeInput, deleteInput, snoozeInput, taskInput } from './schema';
import { nextOccurrence, type TaskType } from './service';

const toDate = (s: string | null | undefined) => (s ? new Date(s) : null);

async function setReminder(tx: Tx, orgId: string, taskId: string, userId: string, dueAt: Date | null, before: number | null | undefined) {
  await tx
    .update(reminders)
    .set({ status: 'cancelled' })
    .where(and(eq(reminders.entityType, 'task'), eq(reminders.entityId, taskId), eq(reminders.status, 'pending')));
  if (!dueAt || before == null) return null;
  const sendAt = new Date(dueAt.getTime() - before * 60_000);
  await tx.insert(reminders).values({ organisationId: orgId, entityType: 'task', entityId: taskId, userId, channel: 'in_app', sendAt });
  return sendAt;
}

async function ownTask(tx: Tx, id: string) {
  const [t] = await tx.select().from(tasks).where(and(eq(tasks.id, id), isNull(tasks.deletedAt))).limit(1);
  if (!t) throw new Error('Task not found');
  return t;
}

export const saveTask = action(
  { module: 'tasks', perm: 'create', input: taskInput, audit: { action: 'update', entityType: 'tasks' }, tags: ['tasks'] },
  async ({ tx, session, input, setAudit }) => {
    const dueAt = toDate(input.dueAt);
    const assigneeId = input.assigneeId ?? session.userId;
    const values = {
      type: input.type as TaskType,
      title: input.title,
      description: input.description ?? null,
      assigneeId,
      leadId: input.leadId ?? null,
      contactId: input.contactId ?? null,
      listingId: input.listingId ?? null,
      dueAt,
      priority: input.priority,
      recurrenceRule: input.recurrenceRule ?? null,
      updatedBy: session.userId,
    };
    let id = input.id;
    if (id) {
      await ownTask(tx, id);
      await tx.update(tasks).set({ ...values, updatedAt: new Date() }).where(eq(tasks.id, id));
    } else {
      const [row] = await tx
        .insert(tasks)
        .values({ ...values, organisationId: session.orgId, createdBy: session.userId, source: 'manual' })
        .returning({ id: tasks.id });
      id = row!.id;
      setAudit({ summary: `Created task "${input.title}"` });
    }
    const remindAt = await setReminder(tx, session.orgId, id, assigneeId, dueAt, input.remindBeforeMinutes);
    await tx.update(tasks).set({ remindAt }).where(eq(tasks.id, id));
    return { id };
  },
);

/** Complete or reopen (undo). Completing a recurring task creates the next occurrence once. */
export const completeTask = action(
  { module: 'tasks', perm: 'edit', input: completeInput, audit: { action: 'update', entityType: 'tasks' }, tags: ['tasks'] },
  async ({ tx, session, input }) => {
    const t = await ownTask(tx, input.id);
    if (!input.done) {
      await tx.update(tasks).set({ status: 'open', completedAt: null, outcome: null, updatedAt: new Date() }).where(eq(tasks.id, t.id));
      // Undo also removes the next occurrence that completion spawned, if it is untouched.
      if (t.recurrenceRule && t.dueAt) {
        await tx
          .update(tasks)
          .set({ deletedAt: new Date() })
          .where(and(eq(tasks.parentTaskId, t.parentTaskId ?? t.id), eq(tasks.status, 'open'), isNull(tasks.deletedAt), gt(tasks.dueAt, t.dueAt)));
      }
      return { id: t.id, nextId: null };
    }
    await tx
      .update(tasks)
      .set({ status: 'done', completedAt: new Date(), outcome: input.outcome ?? null, updatedAt: new Date(), updatedBy: session.userId })
      .where(eq(tasks.id, t.id));
    let nextId: string | null = null;
    if (t.recurrenceRule && t.dueAt) {
      const root = t.parentTaskId ?? t.id;
      // 1-based index of this occurrence in the series (root is 1), for COUNT.
      const index = t.parentTaskId
        ? 1 + (await tx.$count(tasks, and(eq(tasks.parentTaskId, root), isNull(tasks.deletedAt), lte(tasks.dueAt, t.dueAt))))
        : 1;
      const next = nextOccurrence(t.recurrenceRule, t.dueAt, index);
      if (next) {
        const [row] = await tx
          .insert(tasks)
          .values({
            organisationId: t.organisationId,
            type: t.type,
            title: t.title,
            description: t.description,
            assigneeId: t.assigneeId,
            leadId: t.leadId,
            contactId: t.contactId,
            listingId: t.listingId,
            dueAt: next,
            priority: t.priority,
            recurrenceRule: t.recurrenceRule,
            parentTaskId: root,
            source: t.source,
            createdBy: session.userId,
          })
          .returning({ id: tasks.id });
        nextId = row!.id;
        if (t.remindAt) await setReminder(tx, t.organisationId, nextId, t.assigneeId, next, (t.dueAt.getTime() - t.remindAt.getTime()) / 60_000);
      }
    }
    await tx
      .update(reminders)
      .set({ status: 'cancelled' })
      .where(and(eq(reminders.entityType, 'task'), eq(reminders.entityId, t.id), eq(reminders.status, 'pending')));
    return { id: t.id, nextId };
  },
);

export const snoozeTask = action(
  { module: 'tasks', perm: 'edit', input: snoozeInput, audit: { action: 'update', entityType: 'tasks' }, tags: ['tasks'] },
  async ({ tx, input }) => {
    const t = await ownTask(tx, input.id);
    const until = new Date(input.until);
    await tx.update(tasks).set({ status: 'open', dueAt: until, updatedAt: new Date() }).where(eq(tasks.id, t.id));
    if (t.remindAt && t.dueAt) await setReminder(tx, t.organisationId, t.id, t.assigneeId, until, (t.dueAt.getTime() - t.remindAt.getTime()) / 60_000);
    return { id: t.id, previousDueAt: t.dueAt?.toISOString() ?? null };
  },
);

export const deleteTask = action(
  { module: 'tasks', perm: 'delete', input: deleteInput, audit: { action: 'delete', entityType: 'tasks' }, tags: ['tasks'] },
  async ({ tx, input }) => {
    const [t] = await tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, input.id)).limit(1);
    if (!t) throw new Error('Task not found');
    await tx.update(tasks).set({ deletedAt: input.deleted ? new Date() : null }).where(eq(tasks.id, t.id));
    return { id: t.id };
  },
);
