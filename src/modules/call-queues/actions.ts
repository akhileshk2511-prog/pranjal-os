'use server';
// Call queue actions. Contract for the dialer (lane D):
//   claimNext({ queueId }) -> ClaimedItem | null      (locks the item for the caller; masked number only)
//   releaseQueueItem({ itemId, skip? })               (unlock, or skip out of the list)
//   setDisposition in modules/calls/actions completes the item with the queue's retry rules.
// Builder: createQueue, addQueueMembers, activateQueue (TRAI gate + DND scrub), pauseQueue, runDndScrub.
import { and, eq, inArray, isNull, sql, gte, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { callQueueItems, callQueueMembers, callQueues, contacts, leads, users } from '@/db/schema';
import type { Tx } from '@/db/client';
import { action, ActionError } from '@/lib/action';
import { enqueue } from '@/lib/jobs';
import { leadVisibleWhere } from '@/modules/leads/detail/access';
import { claimNextItem, refreshStats, releaseItem, scrubQueue, type ClaimedItem } from './engine';
import { createQueueSchema, type LeadFilter } from './schema';
import { complianceCheck, dedupeRows, initialScrub } from './service';
import type { Session } from '@/lib/auth/types';

async function filteredLeads(tx: Tx, session: Session, f: LeadFilter): Promise<{ leadId: string; contactId: string; phone: string | null; owner: string | null }[]> {
  const where: (SQL | undefined)[] = [leadVisibleWhere(session, 'view'), inArray(leads.status, f.statuses)];
  if (f.temperatures?.length) where.push(inArray(leads.temperature, f.temperatures));
  if (f.sourceIds?.length) where.push(inArray(leads.sourceId, f.sourceIds));
  if (f.ownerIds?.length) where.push(inArray(leads.ownerUserId, f.ownerIds));
  if (f.campaignId) where.push(eq(leads.campaignId, f.campaignId));
  if (f.createdWithinDays) where.push(gte(leads.createdAt, new Date(Date.now() - f.createdWithinDays * 86_400_000)));
  if (f.notContactedOnly) where.push(isNull(leads.firstContactedAt));
  return tx
    .select({ leadId: leads.id, contactId: leads.contactId, phone: contacts.primaryPhone, owner: leads.ownerUserId })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .where(and(...where))
    .orderBy(sql`${leads.score} desc`, sql`${leads.createdAt} desc`)
    .limit(f.limit);
}

export const createQueue = action(
  { module: 'call_queues', perm: 'create', input: createQueueSchema, audit: { action: 'create', entityType: 'call_queues' }, tags: ['call-queues'] },
  async ({ tx, session, input }) => {
    type Row = { leadId: string | null; contactId: string | null; phone: string; owner: string | null };
    let rows: Row[] = [];
    let skipped = { duplicates: 0, invalid: 0 };
    if (input.source.kind === 'filter') {
      rows = (await filteredLeads(tx, session, input.source.filter)).filter((r) => r.phone).map((r) => ({ ...r, phone: r.phone! }));
    } else if (input.source.kind === 'leads') {
      const ids = input.source.leadIds;
      rows = (
        await tx
          .select({ leadId: leads.id, contactId: leads.contactId, phone: contacts.primaryPhone, owner: leads.ownerUserId })
          .from(leads)
          .innerJoin(contacts, eq(contacts.id, leads.contactId))
          .where(and(inArray(leads.id, ids), leadVisibleWhere(session, 'view')))
      )
        .filter((r) => r.phone)
        .map((r) => ({ ...r, phone: r.phone! }));
    } else {
      // Uploaded list (cold calling data): link to existing contacts where the number is known.
      const d = dedupeRows(input.source.rows);
      skipped = { duplicates: d.duplicates, invalid: d.invalid };
      const keys = d.rows.map((r) => r.phone.replace(/\D/g, '').slice(-10));
      const known = keys.length
        ? await tx.select({ id: contacts.id, key: contacts.phoneNormalized }).from(contacts).where(and(inArray(contacts.phoneNormalized, keys), isNull(contacts.deletedAt)))
        : [];
      const byKey = new Map(known.map((k) => [k.key, k.id]));
      rows = d.rows.map((r, i) => ({ leadId: null, contactId: byKey.get(keys[i]!) ?? null, phone: `+91${keys[i]}`, owner: null }));
    }
    const dd = dedupeRows(rows);
    rows = dd.rows;
    if (!rows.length) throw new ActionError('No callable numbers in this list');

    const [q] = await tx
      .insert(callQueues)
      .values({
        organisationId: session.orgId,
        createdBy: session.userId,
        name: input.name,
        campaignId: input.campaignId ?? null,
        mode: input.mode,
        listKind: input.listKind,
        uses140Series: input.uses140Series,
        callerIdNumber: input.callerIdNumber || null,
        dndScrub: initialScrub(input.listKind),
        scriptId: input.scriptId ?? null,
        retryRules: { maxAttempts: input.maxAttempts, byDisposition: {} },
        ...(input.callingHours ? { callingHours: input.callingHours } : {}),
        status: 'draft',
        filterDefinition: input.source.kind === 'filter' ? (input.source.filter as Record<string, unknown>) : { kind: input.source.kind },
        stats: { total: rows.length, done: 0, connects: 0 },
      })
      .returning({ id: callQueues.id });
    const queueId = q!.id;

    const members = input.memberIds.length ? await tx.select({ id: users.id }).from(users).where(and(inArray(users.id, input.memberIds), isNull(users.deletedAt))) : [];
    if (members.length) await tx.insert(callQueueMembers).values(members.map((m) => ({ organisationId: session.orgId, queueId, userId: m.id })));

    const chunk = 500;
    for (let i = 0; i < rows.length; i += chunk) {
      await tx.insert(callQueueItems).values(
        rows.slice(i, i + chunk).map((r, j) => ({
          organisationId: session.orgId,
          queueId,
          leadId: r.leadId,
          contactId: r.contactId,
          phone: r.phone,
          priority: 0,
          assignedUserId: input.distribute && members.length ? members[(i + j) % members.length]!.id : null,
        })),
      );
    }
    return { id: queueId, items: rows.length, duplicates: skipped.duplicates + dd.duplicates, invalid: skipped.invalid + dd.invalid };
  },
);

export const updateQueueSettings = action(
  {
    module: 'call_queues',
    perm: 'edit',
    input: z.object({ queueId: z.uuid(), uses140Series: z.boolean().optional(), callerIdNumber: z.string().trim().max(20).nullable().optional(), maxAttempts: z.number().int().min(1).max(10).optional(), mode: z.enum(['manual', 'preview', 'power']).optional() }),
    audit: { action: 'update', entityType: 'call_queues' },
    tags: ['call-queues'],
  },
  async ({ tx, input }) => {
    const [q] = await tx.select().from(callQueues).where(eq(callQueues.id, input.queueId)).limit(1);
    if (!q) throw new ActionError('Queue not found');
    await tx
      .update(callQueues)
      .set({
        ...(input.uses140Series !== undefined ? { uses140Series: input.uses140Series } : {}),
        ...(input.callerIdNumber !== undefined ? { callerIdNumber: input.callerIdNumber || null } : {}),
        ...(input.mode ? { mode: input.mode } : {}),
        ...(input.maxAttempts ? { retryRules: { ...q.retryRules, maxAttempts: input.maxAttempts } } : {}),
      })
      .where(eq(callQueues.id, q.id));
    return { id: q.id };
  },
);

export const addQueueMembers = action(
  { module: 'call_queues', perm: 'edit', input: z.object({ queueId: z.uuid(), userIds: z.array(z.uuid()).min(1), dailyTarget: z.number().int().min(1).max(1000).optional() }), tags: ['call-queues'] },
  async ({ tx, session, input }) => {
    await tx
      .insert(callQueueMembers)
      .values(input.userIds.map((u) => ({ organisationId: session.orgId, queueId: input.queueId, userId: u, dailyTarget: input.dailyTarget ?? null })))
      .onConflictDoNothing();
    return { added: input.userIds.length };
  },
);

export const removeQueueMember = action(
  { module: 'call_queues', perm: 'edit', input: z.object({ queueId: z.uuid(), userId: z.uuid() }), tags: ['call-queues'] },
  async ({ tx, input }) => {
    await tx.delete(callQueueMembers).where(and(eq(callQueueMembers.queueId, input.queueId), eq(callQueueMembers.userId, input.userId)));
    await tx.update(callQueueItems).set({ assignedUserId: null }).where(and(eq(callQueueItems.queueId, input.queueId), eq(callQueueItems.assignedUserId, input.userId), eq(callQueueItems.status, 'pending')));
    return { ok: true };
  },
);

/** Runs the DND scrub now (in this request; lists are capped at 5,000 items). */
export const runDndScrub = action(
  { module: 'call_queues', perm: 'edit', input: z.object({ queueId: z.uuid() }), audit: { action: 'update', entityType: 'call_queues' }, tags: ['call-queues'] },
  async ({ tx, input, setAudit }) => {
    const r = await scrubQueue(tx, input.queueId);
    setAudit({ entityId: input.queueId, summary: `DND scrub: ${r.blocked} of ${r.checked} blocked` });
    return r;
  },
);

/** TRAI gate: a cold list needs a 140-series caller ID and a DND scrub before it can go live. */
export const activateQueue = action(
  { module: 'call_queues', perm: 'edit', input: z.object({ queueId: z.uuid() }), audit: { action: 'update', entityType: 'call_queues' }, tags: ['call-queues'] },
  async ({ tx, input, setAudit }) => {
    const [q] = await tx.select().from(callQueues).where(and(eq(callQueues.id, input.queueId), isNull(callQueues.deletedAt))).limit(1);
    if (!q) throw new ActionError('Queue not found');
    const check = complianceCheck(q);
    if (!check.ok) throw new ActionError(check.problems.join(' '));
    let scrub: { checked: number; blocked: number } | null = null;
    if (check.needsScrub) scrub = await scrubQueue(tx, q.id);
    await tx.update(callQueues).set({ status: 'active' }).where(eq(callQueues.id, q.id));
    await refreshStats(tx, q.id);
    setAudit({ entityId: q.id, summary: `Queue live${scrub ? `, DND blocked ${scrub.blocked}` : ''}` });
    return { id: q.id, scrub };
  },
);

export const pauseQueue = action(
  { module: 'call_queues', perm: 'edit', input: z.object({ queueId: z.uuid() }), audit: { action: 'update', entityType: 'call_queues' }, tags: ['call-queues'] },
  async ({ tx, input }) => {
    await tx.update(callQueues).set({ status: 'paused' }).where(eq(callQueues.id, input.queueId));
    await tx.update(callQueueItems).set({ status: 'pending', lockedBy: null, lockedAt: null }).where(and(eq(callQueueItems.queueId, input.queueId), eq(callQueueItems.status, 'in_progress')));
    return { id: input.queueId };
  },
);

/** Queue the scrub as a background job instead (large uploaded lists). */
export const scheduleDndScrub = action(
  { module: 'call_queues', perm: 'edit', input: z.object({ queueId: z.uuid() }) },
  async ({ session, input }) => {
    await enqueue('queue.scrub', { orgId: session.orgId, queueId: input.queueId }, { singletonKey: `scrub:${input.queueId}`, singletonSeconds: 60 });
    return { queued: true };
  },
);

async function assertMember(tx: Tx, session: Session, queueId: string): Promise<void> {
  if (session.roleKey !== 'caller' && session.roleKey !== 'agent') return; // managers may work any queue
  const [m] = await tx.select({ id: callQueueMembers.id }).from(callQueueMembers).where(and(eq(callQueueMembers.queueId, queueId), eq(callQueueMembers.userId, session.userId))).limit(1);
  if (!m) throw new ActionError('You are not on this calling list');
}

export const claimNext = action(
  { module: 'call_queues', perm: 'view', input: z.object({ queueId: z.uuid() }) },
  async ({ tx, session, input }): Promise<ClaimedItem | null> => {
    await assertMember(tx, session, input.queueId);
    return claimNextItem(tx, { queueId: input.queueId, userId: session.userId });
  },
);

export const releaseQueueItem = action(
  { module: 'call_queues', perm: 'view', input: z.object({ itemId: z.uuid(), skip: z.boolean().optional() }) },
  async ({ tx, session, input }) => {
    await releaseItem(tx, { itemId: input.itemId, userId: session.userId, skip: input.skip });
    return { ok: true };
  },
);
