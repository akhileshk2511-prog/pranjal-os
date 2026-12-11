// Hooks other modules call to create tasks. M6 (telephony) calls createMissedCallCallbackTask on a missed call.
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { tasks } from '@/db/schema';
import { notify } from './notify';

/**
 * Missed inbound call: one open callback task for the lead owner, due in 5 minutes. Idempotent per lead:
 * if an open missed-call callback exists it is pulled forward instead of duplicated.
 */
export async function createMissedCallCallbackTask(
  tx: Tx,
  input: { orgId: string; assigneeId: string; leadId?: string | null; contactId?: string | null; callerName?: string | null; at?: Date },
): Promise<string> {
  const due = new Date((input.at ?? new Date()).getTime() + 5 * 60_000);
  if (input.leadId) {
    const [open] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.leadId, input.leadId), eq(tasks.source, 'missed_call'), inArray(tasks.status, ['open', 'snoozed']), isNull(tasks.deletedAt)))
      .limit(1);
    if (open) {
      await tx.update(tasks).set({ dueAt: due, status: 'open', priority: 'high' }).where(eq(tasks.id, open.id));
      return open.id;
    }
  }
  const title = `Call back ${input.callerName ?? 'missed caller'}`;
  const [row] = await tx
    .insert(tasks)
    .values({
      organisationId: input.orgId,
      type: 'callback',
      title,
      assigneeId: input.assigneeId,
      leadId: input.leadId ?? null,
      contactId: input.contactId ?? null,
      dueAt: due,
      priority: 'high',
      source: 'missed_call',
    })
    .returning({ id: tasks.id });
  await notify(tx, {
    orgId: input.orgId,
    userId: input.assigneeId,
    type: 'task.missed_call',
    title: 'Missed call: callback task added',
    body: title,
    url: input.leadId ? `/app/leads/${input.leadId}` : '/app/tasks',
    entityType: 'task',
    entityId: row!.id,
    tone: 'warning',
  });
  return row!.id;
}
