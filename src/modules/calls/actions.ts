'use server';
// Call actions. Contract for the dialer (lane D) and the CallButton:
//   startCall({ leadId } | { contactId } | { queueItemId })      -> StartedCall (masked number only)
//   hangupCall({ callId })                                        -> { status }
//   setDisposition({ callId, dispositionId, notes?, nextStep?, followUpAt? }) -> { queueItem: NextAttempt | null, taskId }
//   logExternalCall({ leadId, direction, connected, durationSec, dispositionId?, notes? }) -> { callId }
//   getCallState(callId) -> CallState | null     listDispositions() -> DispositionOption[]
// Realtime: `call.updated` (CallUpdate) on user:{id} and lead:{id}; see ./events.
import { after } from 'next/server';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg, type Tx } from '@/db/client';
import { callQueueItems, callQueues, calls, contacts, dispositions, leads, suppressionList, tasks } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import type { Session } from '@/lib/auth/types';
import { can, maskPhone, scopeWhere } from '@/lib/rbac';
import { telephony } from '@/integrations/telephony';
import { completeItem, markAttempt } from '@/modules/call-queues/engine';
import type { NextAttempt } from '@/modules/call-queues/service';
import { resolveLead } from '@/modules/leads/detail/access';
import { publishActivity } from '@/modules/timeline/write';
import type { CallState, DispositionOption, StartedCall } from './events';
import { PlaceCallError, placeCall } from './place';
import { broadcast, markFirstContact, upsertCallActivity } from './processor';
import { isTerminal, phoneDigits } from './service';

async function loadCall(tx: Tx, session: Session, callId: string, perm: 'view' | 'edit') {
  const scoped = scopeWhere(session, 'calls', perm, calls.userId);
  const [c] = await tx
    .select()
    .from(calls)
    .where(and(eq(calls.id, callId), isNull(calls.deletedAt), scoped ?? sql`true`))
    .limit(1);
  return c ?? null;
}

const startInput = z
  .object({
    leadId: z.string().min(1).optional(),
    contactId: z.uuid().optional(),
    queueItemId: z.uuid().optional(),
  })
  .refine((v) => !!(v.leadId || v.contactId || v.queueItemId), { message: 'Pick someone to call' });

export const startCall = action(
  { module: 'calls', perm: 'create', input: startInput, audit: { action: 'create', entityType: 'calls' } },
  async ({ tx, session, input, setAudit }): Promise<StartedCall> => {
    let leadId: string | null = null;
    let contactId: string | null = null;
    let leadCode: string | null = null;
    let queueId: string | null = null;
    let queueItemId: string | null = null;
    let callerId: string | null = null;
    let promotional = false;
    let phone: string | null = null;

    if (input.queueItemId) {
      if (!can(session, 'call_queues', 'view')) throw new ActionError('You cannot call from queues');
      const [it] = await tx
        .select({ id: callQueueItems.id, phone: callQueueItems.phone, leadId: callQueueItems.leadId, contactId: callQueueItems.contactId, assigned: callQueueItems.assignedUserId, lockedBy: callQueueItems.lockedBy, status: callQueueItems.status, queueId: callQueues.id, qStatus: callQueues.status, listKind: callQueues.listKind, callerId: callQueues.callerIdNumber })
        .from(callQueueItems)
        .innerJoin(callQueues, eq(callQueues.id, callQueueItems.queueId))
        .where(and(eq(callQueueItems.id, input.queueItemId), isNull(callQueueItems.deletedAt)))
        .limit(1);
      if (!it) throw new ActionError('Queue item not found');
      if (it.qStatus !== 'active') throw new ActionError('This queue is not active');
      if (it.status === 'dnd_blocked') throw new ActionError('This number is on the DND registry');
      if ((it.assigned && it.assigned !== session.userId) || (it.lockedBy && it.lockedBy !== session.userId)) throw new ActionError('Another caller has this lead');
      ({ phone, leadId, contactId } = it);
      queueId = it.queueId;
      queueItemId = it.id;
      callerId = it.callerId;
      promotional = it.listKind === 'cold';
    } else if (input.leadId) {
      const l = await resolveLead(tx, session, input.leadId, 'view');
      if (!l) throw new ActionError('Lead not found');
      leadId = l.id;
      contactId = l.contactId;
    } else if (input.contactId) {
      const [l] = await tx.select({ id: leads.id }).from(leads).where(and(eq(leads.contactId, input.contactId), isNull(leads.deletedAt))).orderBy(sql`${leads.createdAt} desc`).limit(1);
      const visible = l ? await resolveLead(tx, session, l.id, 'view') : null;
      if (visible) {
        leadId = visible.id;
        contactId = visible.contactId;
      } else if (can(session, 'contacts', 'view') && !scopeWhere(session, 'contacts', 'view', contacts.ownerUserId)) {
        contactId = input.contactId;
      } else throw new ActionError('Contact not found');
    }

    if (!phone && contactId) {
      const [c] = await tx.select({ p: contacts.primaryPhone }).from(contacts).where(eq(contacts.id, contactId)).limit(1);
      phone = c?.p ?? null;
    }
    if (leadId) {
      const [l] = await tx.select({ code: leads.code }).from(leads).where(eq(leads.id, leadId)).limit(1);
      leadCode = l?.code ?? null;
    }
    const [c] = contactId ? await tx.select({ name: contacts.fullName }).from(contacts).where(eq(contacts.id, contactId)).limit(1) : [];

    try {
      const placed = await placeCall(tx, { orgId: session.orgId, userId: session.userId, customerPhone: phone ?? '', leadId, contactId, queueId, queueItemId, callerId, promotional });
      if (queueItemId) await markAttempt(tx, queueItemId, session.userId);
      setAudit({ entityId: placed.callId, summary: `Call to ${placed.maskedNumber}` });
      return { callId: placed.callId, status: placed.status, maskedNumber: placed.maskedNumber, name: c?.name ?? 'Unknown', leadId, leadCode, queueItemId, provider: placed.provider };
    } catch (e) {
      if (e instanceof PlaceCallError) throw new ActionError(e.message);
      throw e;
    }
  },
);

export const hangupCall = action(
  { module: 'calls', perm: 'edit', input: z.object({ callId: z.uuid() }) },
  async ({ tx, session, input }) => {
    const c = await loadCall(tx, session, input.callId, 'edit');
    if (!c) throw new ActionError('Call not found');
    if (isTerminal(c.status) || !c.providerCallId) return { status: c.status };
    await telephony(c.provider).hangup(c.providerCallId);
    return { status: c.status };
  },
);

export const setDisposition = action(
  {
    module: 'calls',
    perm: 'edit',
    input: z.object({
      callId: z.uuid(),
      dispositionId: z.uuid(),
      notes: z.string().trim().max(4000).optional(),
      nextStep: z.string().trim().max(500).optional(),
      followUpAt: z.iso.datetime({ offset: true }).optional(),
    }),
    audit: { action: 'update', entityType: 'calls' },
  },
  async ({ tx, session, input, setAudit }): Promise<{ queueItem: NextAttempt | null; taskId: string | null }> => {
    const c = await loadCall(tx, session, input.callId, 'edit');
    if (!c) throw new ActionError('Call not found');
    const [d] = await tx.select().from(dispositions).where(and(eq(dispositions.id, input.dispositionId), isNull(dispositions.deletedAt))).limit(1);
    if (!d) throw new ActionError('Pick an outcome');
    const followUpAt = input.followUpAt ? new Date(input.followUpAt) : null;
    if (d.requiresFollowUp && !followUpAt && d.category === 'callback') throw new ActionError('Pick a callback time', { followUpAt: ['Required for this outcome'] });

    await tx.update(calls).set({ dispositionId: d.id, notes: input.notes ?? c.notes, nextStep: input.nextStep ?? c.nextStep, followUpAt }).where(eq(calls.id, c.id));
    const updated = { ...c, dispositionId: d.id, notes: input.notes ?? c.notes, nextStep: input.nextStep ?? c.nextStep, followUpAt };
    setAudit({ entityId: c.id, summary: `Outcome: ${d.label}` });

    const connected = d.category.startsWith('connected') || d.category === 'callback';
    if (connected && c.leadId && (c.answeredAt || c.isExternalLog)) await markFirstContact(tx, c.leadId);

    if (d.category === 'dnd' && c.toNumber) {
      // The customer asked not to be called: suppress the number for every channel.
      await tx
        .insert(suppressionList)
        .values({ organisationId: session.orgId, value: `+91${phoneDigits(c.direction === 'outbound' ? c.toNumber : c.fromNumber)}`, reason: 'opt_out', source: `call:${c.id}` })
        .onConflictDoNothing();
    }

    let taskId: string | null = null;
    if (followUpAt || d.requiresFollowUp) {
      const due = followUpAt ?? new Date(Date.now() + 24 * 3600_000);
      const [t] = await tx
        .insert(tasks)
        .values({
          organisationId: session.orgId,
          type: d.category === 'callback' ? 'callback' : 'follow_up',
          title: `${d.category === 'callback' ? 'Call back' : 'Follow up'}${input.nextStep ? `: ${input.nextStep}` : ''}`.slice(0, 200),
          assigneeId: session.userId,
          leadId: c.leadId,
          contactId: c.contactId,
          dueAt: due,
          priority: 'normal',
          source: 'call_outcome',
          createdBy: session.userId,
        })
        .returning({ id: tasks.id });
      taskId = t!.id;
    }

    let queueItem: NextAttempt | null = null;
    if (c.queueItemId) {
      queueItem = await completeItem(tx, { itemId: c.queueItemId, userId: session.userId, disposition: { id: d.id, key: d.key, category: d.category, endsQueueItem: d.endsQueueItem, retryAfterMinutes: d.retryAfterMinutes }, followUpAt, connected: !!c.answeredAt });
    }

    if (isTerminal(c.status)) {
      const item = await upsertCallActivity(tx, updated);
      if (item) after(() => publishActivity(session.orgId, item));
    }
    after(() => broadcast(updated));
    return { queueItem, taskId };
  },
);

export const logExternalCall = action(
  {
    module: 'calls',
    perm: 'create',
    input: z.object({
      leadId: z.string().min(1),
      direction: z.enum(['outbound', 'inbound']).default('outbound'),
      connected: z.boolean(),
      durationSec: z.number().int().min(0).max(36_000).default(0),
      dispositionId: z.uuid().optional(),
      notes: z.string().trim().max(4000).optional(),
      at: z.iso.datetime({ offset: true }).optional(),
    }),
    audit: { action: 'create', entityType: 'calls' },
  },
  async ({ tx, session, input }) => {
    const l = await resolveLead(tx, session, input.leadId, 'view');
    if (!l) throw new ActionError('Lead not found');
    const at = input.at ? new Date(input.at) : new Date();
    const status = input.connected ? 'completed' : input.direction === 'inbound' ? 'missed' : 'no_answer';
    const [row] = await tx
      .insert(calls)
      .values({
        organisationId: session.orgId,
        leadId: l.id,
        contactId: l.contactId,
        userId: session.userId,
        direction: input.direction,
        status,
        provider: 'mock',
        isExternalLog: true,
        masked: true,
        startedAt: at,
        answeredAt: input.connected ? at : null,
        endedAt: new Date(at.getTime() + input.durationSec * 1000),
        durationSeconds: input.durationSec,
        talkSeconds: input.connected ? input.durationSec : 0,
        dispositionId: input.dispositionId ?? null,
        notes: input.notes ?? null,
      })
      .returning();
    if (input.connected) await markFirstContact(tx, l.id, at);
    const item = await upsertCallActivity(tx, row!);
    if (item) after(() => publishActivity(session.orgId, item));
    return { callId: row!.id };
  },
);

/** Live call state for the call pill and the dialer. Numbers are always masked. */
export async function getCallState(callId: string): Promise<CallState | null> {
  const session = await requireSession();
  if (!can(session, 'calls', 'view')) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const c = await loadCall(tx, session, callId, 'view');
    if (!c) return null;
    const [extra] = await tx
      .select({ name: contacts.fullName, code: leads.code })
      .from(calls)
      .leftJoin(contacts, eq(contacts.id, calls.contactId))
      .leftJoin(leads, eq(leads.id, calls.leadId))
      .where(eq(calls.id, c.id))
      .limit(1);
    const [rec] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from call_recordings where call_id = ${c.id}`);
    const customer = c.direction === 'outbound' ? c.toNumber : c.fromNumber;
    return {
      callId: c.id,
      status: c.status,
      direction: c.direction,
      leadId: c.leadId,
      leadCode: extra?.code ?? null,
      queueItemId: c.queueItemId,
      answeredAt: c.answeredAt?.toISOString() ?? null,
      endedAt: c.endedAt?.toISOString() ?? null,
      startedAt: c.startedAt?.toISOString() ?? null,
      durationSeconds: c.durationSeconds,
      talkSeconds: c.talkSeconds,
      hasRecording: Number(rec?.n ?? 0) > 0,
      maskedNumber: maskPhone(customer) ?? 'Hidden',
      name: extra?.name ?? 'Unknown',
      dispositionId: c.dispositionId,
    };
  });
}

export async function listDispositions(): Promise<DispositionOption[]> {
  const session = await requireSession();
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) =>
    tx
      .select({
        id: dispositions.id,
        key: dispositions.key,
        label: dispositions.label,
        category: dispositions.category,
        hotkey: dispositions.hotkey,
        requiresFollowUp: dispositions.requiresFollowUp,
        endsQueueItem: dispositions.endsQueueItem,
        retryAfterMinutes: dispositions.retryAfterMinutes,
      })
      .from(dispositions)
      .where(and(isNull(dispositions.deletedAt), eq(dispositions.isActive, true)))
      .orderBy(asc(dispositions.position), asc(dispositions.label)),
  );
}
