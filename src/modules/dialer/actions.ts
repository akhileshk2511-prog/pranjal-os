'use server';
// Calling floor server actions. All are small single-transaction writes so the call screen never waits.
// The browser updates optimistically; these persist and broadcast to the wallboard after commit.
import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { callQueueItems, callQueues, calls, dispositions, leads, tasks, users } from '@/db/schema';
import { activeTelephony, planOutbound } from '@/integrations/telephony';
import { action, ActionError } from '@/lib/action';
import { publish } from '@/lib/realtime/server';
import { notify } from '@/modules/tasks/notify';
import { publishActivity, recordActivity } from '@/modules/timeline/write';
import { isConnectedCategory } from './dispositions';
import { claimNext, releaseMyLocks } from './queries';
import { nextAttempt } from './retry';
import { FLOOR_EVENT, type FloorEvent, type PlaceCallResult, type SimStep } from './types';

const floorTopic = (orgId: string) => `org:${orgId}:calls` as const;

function floorPing(orgId: string, e: FloorEvent) {
  after(() => publish(floorTopic(orgId), FLOOR_EVENT, e).catch(() => undefined));
}

/** Compressed mock timing. MOCK_CALL_SPEED=fast squeezes a 2 minute call into about a second (e2e and demos). */
function mockScale(): number {
  if (process.env.MOCK_CALL_SPEED === 'fast') return 0.01;
  const v = Number(process.env.MOCK_TELEPHONY_TIME_SCALE ?? '0.04');
  return Number.isFinite(v) && v >= 0 ? v : 0.04;
}

const uuid = z.uuid();

export const claimNextItem = action(
  { module: 'call_queues', perm: 'view', input: z.object({ queueId: uuid, exclude: z.array(uuid).max(10).default([]) }) },
  async ({ tx, session, input }) => claimNext(tx, session.userId, input.queueId, input.exclude),
);

export const releaseLocks = action(
  { module: 'call_queues', perm: 'view', input: z.object({ queueId: uuid }) },
  async ({ tx, session, input }) => {
    const n = await releaseMyLocks(tx, session.userId, input.queueId);
    floorPing(session.orgId, { userId: session.userId, state: 'idle', queueId: input.queueId });
    return { released: n };
  },
);

export const skipItem = action(
  { module: 'call_queues', perm: 'view', input: z.object({ itemId: uuid }) },
  async ({ tx, session, input }) => {
    const [row] = await tx
      .update(callQueueItems)
      .set({ status: 'skipped', lockedBy: null, lockedAt: null, updatedBy: session.userId })
      .where(and(eq(callQueueItems.id, input.itemId), eq(callQueueItems.lockedBy, session.userId)))
      .returning({ id: callQueueItems.id });
    if (!row) throw new ActionError('This lead is no longer assigned to you');
    return { ok: true };
  },
);

/** Places the call for a locked item. Mock telephony also returns the scripted timing so the screen can follow it. */
export const placeCall = action(
  { module: 'calls', perm: 'create', input: z.object({ itemId: uuid }), audit: { action: 'create', entityType: 'calls' } },
  async ({ tx, session, input, setAudit }): Promise<PlaceCallResult> => {
    const [item] = await tx
      .select({ id: callQueueItems.id, queueId: callQueueItems.queueId, phone: callQueueItems.phone, leadId: callQueueItems.leadId, contactId: callQueueItems.contactId, lockedBy: callQueueItems.lockedBy })
      .from(callQueueItems)
      .where(and(eq(callQueueItems.id, input.itemId), isNull(callQueueItems.deletedAt)))
      .limit(1);
    if (!item) throw new ActionError('Queue item not found');
    if (item.lockedBy && item.lockedBy !== session.userId) throw new ActionError('Another caller has this lead');
    const [q] = await tx.select({ callerId: callQueues.callerIdNumber }).from(callQueues).where(eq(callQueues.id, item.queueId)).limit(1);
    const [me] = await tx.select({ phone: users.phone }).from(users).where(eq(users.id, session.userId)).limit(1);
    const adapter = activeTelephony();
    const callId = randomUUID();
    const now = new Date();
    const req = { orgId: session.orgId, callId, agentNumber: me?.phone ?? '+910000000000', customerNumber: item.phone, callerId: q?.callerId ?? null, record: true };
    const res = await adapter.clickToCall(req);
    await tx.insert(calls).values({
      id: callId,
      organisationId: session.orgId,
      createdBy: session.userId,
      leadId: item.leadId,
      contactId: item.contactId,
      userId: session.userId,
      direction: 'outbound',
      status: 'queued',
      provider: adapter.key,
      providerCallId: res.providerCallId,
      fromNumber: q?.callerId ?? null,
      toNumber: item.phone,
      masked: true,
      queueId: item.queueId,
      queueItemId: item.id,
      startedAt: now,
    });
    await tx
      .update(callQueueItems)
      .set({ attempts: sql`${callQueueItems.attempts} + 1`, lastAttemptAt: now, lockedBy: session.userId, lockedAt: now, status: 'in_progress' })
      .where(eq(callQueueItems.id, item.id));
    if (item.leadId) {
      // First outbound dial stops the speed-to-lead clock (KPI "first contact time").
      await tx
        .update(leads)
        .set({ firstContactedAt: now, timeToFirstContactSeconds: sql`greatest(0, extract(epoch from (${now.toISOString()}::timestamptz - ${leads.createdAt}))::int)` })
        .where(and(eq(leads.id, item.leadId), isNull(leads.firstContactedAt)));
    }
    setAudit({ entityId: callId, summary: 'Dialled from the calling floor' });
    floorPing(session.orgId, { userId: session.userId, state: 'dialing', queueId: item.queueId });
    let simulated: SimStep[] | null = null;
    if (adapter.key === 'mock') {
      const scale = mockScale();
      let last = 0;
      simulated = planOutbound(req, res.providerCallId, now)
        .filter((s) => s.event.type !== 'recording.ready')
        .map((s) => {
          // Keep steps ordered and at least 150 ms apart so the screen shows each state.
          const ms = Math.max(last + 150, Math.round(s.atSeconds * scale * 1000));
          last = ms;
          const type = s.event.type === 'call.ringing' ? 'ringing' : s.event.type === 'call.answered' ? 'answered' : 'ended';
          return { afterMs: ms, type, status: s.event.endReason, talkSeconds: s.event.talkSeconds };
        });
    }
    return { callId, provider: adapter.key, simulated };
  },
);

/** Fire-and-forget progress report from the call screen (keeps the wallboard's "on a call" honest). */
export const reportCallState = action(
  { module: 'calls', perm: 'create', input: z.object({ callId: uuid, state: z.enum(['ringing', 'in_progress']) }) },
  async ({ tx, session, input }) => {
    const now = new Date();
    await tx
      .update(calls)
      .set(input.state === 'in_progress' ? { status: 'in_progress', answeredAt: sql`coalesce(${calls.answeredAt}, ${now.toISOString()}::timestamptz)` } : { status: 'ringing' })
      .where(and(eq(calls.id, input.callId), eq(calls.userId, session.userId), isNull(calls.endedAt), sql`${calls.status} in ('queued', 'ringing')`));
    floorPing(session.orgId, { userId: session.userId, state: input.state === 'in_progress' ? 'in_call' : 'ringing' });
    return { ok: true };
  },
);

/** Hang up from the call screen. The screen moves to the outcome form at once; this tells the provider. */
export const hangUpCall = action(
  { module: 'calls', perm: 'create', input: z.object({ callId: uuid }) },
  async ({ tx, session, input }) => {
    const [c] = await tx.select({ providerCallId: calls.providerCallId, provider: calls.provider }).from(calls).where(and(eq(calls.id, input.callId), eq(calls.userId, session.userId))).limit(1);
    if (c?.providerCallId) after(() => activeTelephony().hangup(c.providerCallId!).catch(() => undefined));
    return { ok: true };
  },
);

const quickInput = z
  .object({
    bhk: z.number().min(0).max(20).nullable().optional(),
    budgetPaise: z.number().int().min(0).nullable().optional(),
    localities: z.string().trim().max(300).nullable().optional(),
    possession: z.enum(['immediate', 'within_3m', 'within_6m', 'within_1y', 'beyond_1y', 'flexible']).nullable().optional(),
    furnishing: z.array(z.enum(['unfurnished', 'semi_furnished', 'fully_furnished', 'bare_shell', 'warm_shell', 'plug_and_play'])).optional(),
    temperature: z.enum(['hot', 'warm', 'cold']).optional(),
  })
  .default({});

const saveOutcomeInput = z.object({
  callId: uuid.nullable(),
  itemId: uuid,
  dispositionId: uuid,
  nextStep: z.string().trim().max(300).nullable().optional(),
  followUpAt: z.iso.datetime({ offset: true }).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  quick: quickInput,
  /** What the screen saw, used when no telephony webhook has finalised the call yet. */
  observed: z.object({
    status: z.enum(['completed', 'no_answer', 'busy', 'failed', 'missed', 'cancelled']),
    answered: z.boolean(),
    talkSeconds: z.number().int().min(0).max(36_000),
  }),
});

/**
 * Saves the outcome: call disposition and notes, queue item next state (retry rules), requirement quick edits,
 * a callback task when a follow-up time is set, and a timeline entry. Returns what the screen needs to move on.
 */
export const saveOutcome = action(
  { module: 'calls', perm: 'edit', input: saveOutcomeInput, audit: { action: 'update', entityType: 'calls' } },
  async ({ tx, session, input, setAudit }) => {
    const [d] = await tx.select().from(dispositions).where(eq(dispositions.id, input.dispositionId)).limit(1);
    if (!d) throw new ActionError('Pick an outcome');
    const [item] = await tx
      .select({ id: callQueueItems.id, queueId: callQueueItems.queueId, attempts: callQueueItems.attempts, leadId: callQueueItems.leadId, contactId: callQueueItems.contactId })
      .from(callQueueItems)
      .where(eq(callQueueItems.id, input.itemId))
      .limit(1);
    if (!item) throw new ActionError('Queue item not found');
    const [q] = await tx.select({ retryRules: callQueues.retryRules }).from(callQueues).where(eq(callQueues.id, item.queueId)).limit(1);
    const now = new Date();
    const followUpAt = input.followUpAt ? new Date(input.followUpAt) : null;

    if (input.callId) {
      const o = input.observed;
      const status = o.answered ? 'completed' : o.status === 'completed' ? 'no_answer' : o.status;
      // Finalise from what the screen saw unless the telephony webhook already did.
      await tx
        .update(calls)
        .set({
          status: sql`case when ${calls.endedAt} is null then ${status}::call_status else ${calls.status} end`,
          answeredAt: sql`case when ${calls.endedAt} is null and ${o.answered} then coalesce(${calls.answeredAt}, ${new Date(now.getTime() - o.talkSeconds * 1000).toISOString()}::timestamptz) else ${calls.answeredAt} end`,
          talkSeconds: sql`coalesce(${calls.talkSeconds}, ${o.talkSeconds})`,
          durationSeconds: sql`coalesce(${calls.durationSeconds}, greatest(0, extract(epoch from (${now.toISOString()}::timestamptz - ${calls.startedAt}))::int))`,
          endedAt: sql`coalesce(${calls.endedAt}, ${now.toISOString()}::timestamptz)`,
          dispositionId: d.id,
          notes: input.notes ?? null,
          nextStep: input.nextStep ?? null,
          followUpAt,
          updatedBy: session.userId,
        })
        .where(and(eq(calls.id, input.callId), eq(calls.userId, session.userId)));
    }

    const rules = q?.retryRules ?? { maxAttempts: 3, byDisposition: {} };
    const next = nextAttempt({ attempts: Math.max(1, item.attempts), disposition: d, followUpAt }, rules, now);
    await tx
      .update(callQueueItems)
      .set({
        status: next.status,
        nextAttemptAt: next.nextAttemptAt,
        assignedUserId: next.keepWithCaller ? session.userId : sql`${callQueueItems.assignedUserId}`,
        lastDispositionId: d.id,
        lockedBy: null,
        lockedAt: null,
        updatedBy: session.userId,
      })
      .where(eq(callQueueItems.id, item.id));

    let taskId: string | null = null;
    let leadName = 'lead';
    if (item.leadId) {
      const qk = input.quick;
      const [lead] = await tx.select({ intent: leads.intent, contactId: leads.contactId }).from(leads).where(eq(leads.id, item.leadId)).limit(1);
      const rent = lead?.intent === 'rent' || lead?.intent === 'lease';
      // Typed loosely: some values are SQL expressions.
      const patch: Record<string, unknown> = {};
      if (qk.bhk !== undefined) Object.assign(patch, { bhkMin: qk.bhk, bhkMax: qk.bhk });
      if (qk.budgetPaise !== undefined) Object.assign(patch, rent ? { rentMaxPaise: qk.budgetPaise } : { budgetMaxPaise: qk.budgetPaise });
      if (qk.localities !== undefined) patch.localityNotes = qk.localities;
      if (qk.possession !== undefined) patch.possession = qk.possession;
      if (qk.furnishing !== undefined) patch.furnishing = qk.furnishing;
      if (qk.temperature !== undefined) patch.temperature = qk.temperature;
      if (followUpAt) patch.nextFollowUpAt = followUpAt;
      if (isConnectedCategory(d.category)) patch.status = sql`case when ${leads.status} = 'new' then 'open'::lead_status else ${leads.status} end`;
      if (Object.keys(patch).length) await tx.update(leads).set({ ...(patch as Partial<typeof leads.$inferInsert>), updatedBy: session.userId }).where(eq(leads.id, item.leadId));
      const [c] = await tx.execute<{ full_name: string }>(sql`select full_name from contacts where id = ${lead?.contactId ?? item.contactId}::uuid`);
      leadName = c?.full_name ?? leadName;
    }

    if (followUpAt) {
      const [t] = await tx
        .insert(tasks)
        .values({
          organisationId: session.orgId,
          createdBy: session.userId,
          type: 'callback',
          title: `Call back ${leadName}`,
          description: input.nextStep ?? input.notes ?? null,
          assigneeId: session.userId,
          leadId: item.leadId,
          contactId: item.contactId,
          dueAt: followUpAt,
          remindAt: new Date(followUpAt.getTime() - 5 * 60_000),
          priority: 'high',
          source: 'dialer',
        })
        .returning({ id: tasks.id });
      taskId = t!.id;
      await notify(tx, {
        orgId: session.orgId,
        userId: session.userId,
        type: 'task.callback',
        title: 'Callback scheduled',
        body: `Call back ${leadName}`,
        url: item.leadId ? `/app/leads/${item.leadId}` : '/app/tasks',
        entityType: 'task',
        entityId: taskId,
        tone: 'info',
      });
    }

    if (item.leadId) {
      const talk = input.observed.answered ? input.observed.talkSeconds : 0;
      const activity = await recordActivity(tx, {
        orgId: session.orgId,
        type: 'call',
        subjectType: 'lead',
        subjectId: item.leadId,
        leadId: item.leadId,
        contactId: item.contactId,
        actorUserId: session.userId,
        title: `Call outcome: ${d.label}`,
        body: [input.notes, input.nextStep ? `Next step: ${input.nextStep}` : null].filter(Boolean).join('\n') || null,
        meta: { disposition: d.key, category: d.category, talkSeconds: talk, followUpAt: followUpAt?.toISOString() ?? null, source: 'dialer' },
        refTable: input.callId ? 'calls' : null,
        refId: input.callId,
      });
      after(() => publishActivity(session.orgId, activity).catch(() => undefined));
    }

    setAudit({ entityId: input.callId ?? item.id, summary: `Outcome: ${d.label}` });
    floorPing(session.orgId, { userId: session.userId, state: 'wrap_up', queueId: item.queueId });
    return { status: next.status, finished: next.finished, taskId };
  },
);
