'use server';
// Lead record reads and inline edits. Every mutation: record-level check, audit, timeline entry, realtime after commit.
import { after } from 'next/server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { leadCollaborators, leads, tasks, users } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { fieldAccess } from '@/lib/rbac';
import { publish, topics } from '@/lib/realtime/server';
import { enqueueMatchRecompute } from '@/modules/matching/jobs';
import { enqueueLeadScore } from '@/modules/scoring/jobs';
import { LEAD_UPDATED_EVENT } from '@/modules/timeline/types';
import { publishActivity, recordActivity } from '@/modules/timeline/write';
import { resolveLead } from './access';
import { contactPhones, getLeadRecord } from './queries';
import { REQUIREMENT_LABELS, requirementPatch, type RequirementPatch } from './schema';
import type { LeadRecord } from './types';

export async function fetchLeadRecord(idOrCode: string): Promise<LeadRecord | null> {
  const session = await requireSession();
  if (typeof idOrCode !== 'string' || idOrCode.length > 64) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getLeadRecord(tx, session, idOrCode));
}

function afterLeadChange(orgId: string, leadId: string, patch: Record<string, unknown>, opts: { match?: boolean } = {}) {
  after(async () => {
    await publish(topics.lead(leadId), LEAD_UPDATED_EVENT, { id: leadId, ...patch });
    await publish(topics.orgLeads(orgId), LEAD_UPDATED_EVENT, { id: leadId, ...patch });
    if (opts.match) await enqueueMatchRecompute('requirement', leadId, orgId).catch(() => {});
    await enqueueLeadScore(orgId, leadId).catch(() => {});
  });
}

const MONEY_KEYS = new Set(['budgetMinPaise', 'budgetMaxPaise', 'rentMaxPaise', 'depositMaxPaise']);

export const updateRequirement = action(
  {
    module: 'leads',
    perm: 'edit',
    input: z.object({ leadId: z.string().uuid(), patch: requirementPatch }),
    audit: { action: 'update', entityType: 'leads' },
  },
  async ({ tx, session, input, setAudit }) => {
    const lead = await resolveLead(tx, session, input.leadId, 'edit');
    if (!lead) throw new ActionError('Lead not found or not yours to edit');
    const patch = input.patch as RequirementPatch;
    const keys = Object.keys(patch) as (keyof RequirementPatch)[];
    if (keys.length === 0) throw new ActionError('Nothing to save');
    const [before] = await tx.select().from(leads).where(eq(leads.id, lead.id)).limit(1);
    const previous: Record<string, unknown> = {};
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of keys) {
      const prev = (before as Record<string, unknown>)[k] ?? null;
      previous[k] = prev;
      if (JSON.stringify(prev) !== JSON.stringify(patch[k] ?? null)) changes[k] = { from: prev, to: patch[k] ?? null };
    }
    if (Object.keys(changes).length === 0) return { id: lead.id, previous, changed: [] as string[] };
    await tx
      .update(leads)
      .set({ ...(patch as Record<string, unknown>), updatedBy: session.userId, version: sql`${leads.version} + 1` })
      .where(eq(leads.id, lead.id));
    setAudit({ entityId: lead.id, summary: 'Requirement updated', changes });
    const labels = Object.keys(changes).map((k) => REQUIREMENT_LABELS[k as keyof RequirementPatch] ?? k);
    const item = await recordActivity(tx, {
      orgId: session.orgId,
      type: 'field_change',
      subjectType: 'lead',
      subjectId: lead.id,
      leadId: lead.id,
      contactId: lead.contactId,
      actorUserId: session.userId,
      title: `Requirement updated: ${labels.join(', ')}`,
      meta: { fields: Object.keys(changes), money: Object.keys(changes).filter((k) => MONEY_KEYS.has(k)) },
    });
    after(() => publishActivity(session.orgId, item));
    afterLeadChange(session.orgId, lead.id, { requirement: patch }, { match: true });
    return { id: lead.id, previous, changed: Object.keys(changes) };
  },
);

export const setLeadTemperature = action(
  {
    module: 'leads',
    perm: 'edit',
    input: z.object({ leadId: z.string().uuid(), temperature: z.enum(['hot', 'warm', 'cold']) }),
    audit: { action: 'update', entityType: 'leads' },
  },
  async ({ tx, session, input, setAudit }) => {
    const lead = await resolveLead(tx, session, input.leadId, 'edit');
    if (!lead) throw new ActionError('Lead not found or not yours to edit');
    const [b] = await tx.select({ t: leads.temperature }).from(leads).where(eq(leads.id, lead.id));
    await tx.update(leads).set({ temperature: input.temperature, updatedBy: session.userId }).where(eq(leads.id, lead.id));
    setAudit({ entityId: lead.id, summary: `Temperature set to ${input.temperature}`, changes: { temperature: { from: b?.t, to: input.temperature } } });
    afterLeadChange(session.orgId, lead.id, { temperature: input.temperature });
    return { id: lead.id, previous: b?.t ?? 'warm' };
  },
);

export const revealLeadPhone = action(
  { module: 'leads', perm: 'view', input: z.object({ leadId: z.string().uuid() }) },
  async ({ tx, session, input, audit }) => {
    const access = fieldAccess(session, 'contacts', 'primaryPhone');
    if (access !== 'read' && access !== 'edit') throw new ActionError('Your role cannot see full phone numbers');
    const lead = await resolveLead(tx, session, input.leadId);
    if (!lead) throw new ActionError('Lead not found');
    const phones = await contactPhones(tx, lead.contactId);
    await audit({ action: 'view_sensitive', entityType: 'contacts', entityId: lead.contactId, summary: 'Phone number revealed', meta: { leadId: lead.id } });
    return phones;
  },
);

export const logLeadCall = action(
  {
    module: 'calls',
    perm: 'create',
    input: z.object({
      leadId: z.string().uuid(),
      direction: z.enum(['outbound', 'inbound']).default('outbound'),
      outcome: z.enum(['connected', 'no_answer', 'busy', 'callback', 'not_interested', 'wrong_number']),
      durationSec: z.number().int().min(0).max(36_000).default(0),
      note: z.string().trim().max(2000).optional(),
    }),
  },
  async ({ tx, session, input }) => {
    const lead = await resolveLead(tx, session, input.leadId, 'view');
    if (!lead) throw new ActionError('Lead not found');
    const OUTCOME: Record<typeof input.outcome, string> = {
      connected: 'Connected', no_answer: 'No answer', busy: 'Busy', callback: 'Call back later',
      not_interested: 'Not interested', wrong_number: 'Wrong number',
    };
    const item = await recordActivity(tx, {
      orgId: session.orgId,
      type: 'call',
      subjectType: 'lead',
      subjectId: lead.id,
      leadId: lead.id,
      contactId: lead.contactId,
      actorUserId: session.userId,
      title: `${input.direction === 'outbound' ? 'Outgoing' : 'Incoming'} call: ${OUTCOME[input.outcome]}`,
      body: input.note ?? null,
      meta: { direction: input.direction, outcome: input.outcome, durationSec: input.durationSec, logged: true },
    });
    if (input.outcome === 'connected') {
      await tx
        .update(leads)
        .set({
          firstContactedAt: sql`coalesce(${leads.firstContactedAt}, now())`,
          timeToFirstContactSeconds: sql`coalesce(${leads.timeToFirstContactSeconds}, extract(epoch from now() - ${leads.createdAt})::int)`,
          status: sql`case when ${leads.status} = 'new' then 'open'::lead_status else ${leads.status} end`,
        })
        .where(eq(leads.id, lead.id));
    }
    after(() => publishActivity(session.orgId, item));
    afterLeadChange(session.orgId, lead.id, {});
    return item;
  },
);

const TASK_TITLES = { callback: 'Call back', follow_up: 'Follow up', meeting: 'Meeting', site_visit: 'Site visit', document: 'Collect documents', payment: 'Payment follow up', custom: 'Task' } as const;

export const createLeadTask = action(
  {
    module: 'tasks',
    perm: 'create',
    input: z.object({
      leadId: z.string().uuid(),
      type: z.enum(['callback', 'follow_up', 'meeting', 'site_visit', 'document', 'payment', 'custom']),
      title: z.string().trim().max(200).optional(),
      dueAt: z.string().datetime({ offset: true }),
      listingId: z.string().uuid().optional(),
      note: z.string().trim().max(2000).optional(),
    }),
    audit: { action: 'create', entityType: 'tasks' },
  },
  async ({ tx, session, input }) => {
    const lead = await resolveLead(tx, session, input.leadId);
    if (!lead) throw new ActionError('Lead not found');
    const [l] = await tx.select({ owner: leads.ownerUserId }).from(leads).where(eq(leads.id, lead.id));
    const title = input.title || TASK_TITLES[input.type];
    const dueAt = new Date(input.dueAt);
    const [t] = await tx
      .insert(tasks)
      .values({
        organisationId: session.orgId,
        type: input.type,
        title,
        description: input.note ?? null,
        assigneeId: l?.owner ?? session.userId,
        leadId: lead.id,
        contactId: lead.contactId,
        listingId: input.listingId ?? null,
        dueAt,
        remindAt: new Date(dueAt.getTime() - 30 * 60_000),
        source: 'manual',
        createdBy: session.userId,
        updatedBy: session.userId,
      })
      .returning({ id: tasks.id });
    const dueIso = dueAt.toISOString();
    await tx.update(leads).set({ nextFollowUpAt: sql`least(coalesce(${leads.nextFollowUpAt}, ${dueIso}::timestamptz), ${dueIso}::timestamptz)` }).where(eq(leads.id, lead.id));
    const item = await recordActivity(tx, {
      orgId: session.orgId,
      type: input.type === 'site_visit' ? 'visit' : 'task',
      subjectType: 'lead',
      subjectId: lead.id,
      leadId: lead.id,
      contactId: lead.contactId,
      listingId: input.listingId ?? null,
      actorUserId: session.userId,
      title: input.type === 'site_visit' ? `Site visit booked: ${title}` : `Task: ${title}`,
      body: input.note ?? null,
      meta: { taskId: t!.id, taskType: input.type, dueAt: dueAt.toISOString(), status: 'open' },
      refTable: 'tasks',
      refId: t!.id,
    });
    after(() => publishActivity(session.orgId, item));
    afterLeadChange(session.orgId, lead.id, { nextFollowUpAt: dueAt.toISOString() });
    return { id: t!.id, item };
  },
);

export const setCollaborator = action(
  {
    module: 'leads',
    perm: 'edit',
    input: z.object({ leadId: z.string().uuid(), userId: z.string().uuid(), add: z.boolean() }),
    audit: { action: 'update', entityType: 'leads' },
  },
  async ({ tx, session, input, setAudit }) => {
    const lead = await resolveLead(tx, session, input.leadId, 'edit');
    if (!lead) throw new ActionError('Lead not found or not yours to edit');
    const [u] = await tx.select({ name: users.fullName }).from(users).where(and(eq(users.id, input.userId), isNull(users.deletedAt)));
    if (!u) throw new ActionError('Person not found');
    if (input.add) {
      await tx
        .insert(leadCollaborators)
        .values({ organisationId: session.orgId, leadId: lead.id, userId: input.userId, createdBy: session.userId, updatedBy: session.userId })
        .onConflictDoUpdate({ target: [leadCollaborators.leadId, leadCollaborators.userId], set: { deletedAt: null } });
    } else {
      await tx
        .update(leadCollaborators)
        .set({ deletedAt: new Date() })
        .where(and(eq(leadCollaborators.leadId, lead.id), eq(leadCollaborators.userId, input.userId)));
    }
    setAudit({ entityId: lead.id, summary: `${input.add ? 'Added' : 'Removed'} collaborator ${u.name}` });
    afterLeadChange(session.orgId, lead.id, { collaborators: true });
    return { userId: input.userId, name: u.name, add: input.add };
  },
);
