'use server';
// DPDP request actions. Requests come from the grievance officer's inbox (email, WhatsApp, phone) and are logged
// here against the contact. Erasure needs a second person with contacts.approve; everything is audited.
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '@/db/client';
import { approvalRequests, contacts, dpdpRequests } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { can } from '@/lib/rbac';
import { anonymiseContact, requestDueDays } from './service';

const KINDS = ['access', 'export', 'correction', 'erasure', 'withdraw_consent'] as const;

export const createPrivacyRequest = action(
  {
    module: 'contacts',
    perm: 'export',
    input: z.object({ contactId: z.string().uuid(), kind: z.enum(KINDS), notes: z.string().trim().max(1000).optional() }),
    audit: { action: 'create', entityType: 'dpdp_requests' },
  },
  async ({ tx, session, input, setAudit }) => {
    const [c] = await tx.select({ id: contacts.id, name: contacts.fullName }).from(contacts).where(eq(contacts.id, input.contactId)).limit(1);
    if (!c) throw new ActionError('Contact not found');
    const due = new Date(Date.now() + requestDueDays() * 86_400_000);
    const [r] = await tx
      .insert(dpdpRequests)
      .values({ organisationId: session.orgId, contactId: c.id, kind: input.kind, status: 'open', dueAt: due, notes: input.notes ?? null, createdBy: session.userId })
      .returning({ id: dpdpRequests.id });
    if (input.kind === 'erasure') {
      await tx.insert(approvalRequests).values({
        organisationId: session.orgId,
        kind: 'deletion',
        entityType: 'dpdp_requests',
        entityId: r!.id,
        requestedBy: session.userId,
        payload: { contactId: c.id, contactName: c.name },
        note: input.notes ?? null,
        createdBy: session.userId,
      });
    }
    setAudit({ entityId: r!.id, summary: `Logged a ${input.kind.replace('_', ' ')} request for ${c.name}` });
    return { id: r!.id };
  },
);

async function openRequest(tx: Tx, id: string) {
  const [r] = await tx.select().from(dpdpRequests).where(and(eq(dpdpRequests.id, id), isNull(dpdpRequests.deletedAt))).limit(1);
  if (!r) throw new ActionError('Request not found');
  if (r.status === 'completed' || r.status === 'rejected') throw new ActionError('This request is already closed');
  return r;
}

/** Approves an erasure request and anonymises the contact. The approver must not be the person who logged it. */
export const approveErasure = action(
  { module: 'contacts', perm: 'approve', input: z.object({ id: z.string().uuid() }), audit: { action: 'approve', entityType: 'dpdp_requests' } },
  async ({ tx, session, input, setAudit }) => {
    const r = await openRequest(tx, input.id);
    if (r.kind !== 'erasure' || !r.contactId) throw new ActionError('Only erasure requests need approval');
    const [ap] = await tx
      .select()
      .from(approvalRequests)
      .where(and(eq(approvalRequests.entityType, 'dpdp_requests'), eq(approvalRequests.entityId, r.id), eq(approvalRequests.status, 'pending')))
      .orderBy(desc(approvalRequests.createdAt))
      .limit(1);
    if (!ap) throw new ActionError('No pending approval for this request');
    if (ap.requestedBy === session.userId) throw new ActionError('Someone else must approve an erasure you logged');
    const now = new Date();
    const changed = await anonymiseContact(tx, session.orgId, r.contactId, session.userId);
    await tx.update(approvalRequests).set({ status: 'approved', approverId: session.userId, decidedAt: now, updatedBy: session.userId, updatedAt: now }).where(eq(approvalRequests.id, ap.id));
    await tx.update(dpdpRequests).set({ status: 'completed', completedAt: now, updatedBy: session.userId, updatedAt: now }).where(eq(dpdpRequests.id, r.id));
    setAudit({ entityId: r.id, summary: 'Approved erasure; contact anonymised', meta: { changed } });
    return { id: r.id, changed };
  },
);

/** Closes access, export, correction and consent withdrawal requests once handled. */
export const completePrivacyRequest = action(
  { module: 'contacts', perm: 'export', input: z.object({ id: z.string().uuid(), note: z.string().trim().max(1000).optional() }), audit: { action: 'update', entityType: 'dpdp_requests' } },
  async ({ tx, session, input, setAudit }) => {
    const r = await openRequest(tx, input.id);
    if (r.kind === 'erasure') throw new ActionError('Erasure is completed by approving it');
    if (r.kind === 'withdraw_consent' && r.contactId) {
      await tx.execute(sql`
        insert into contact_consents (organisation_id, contact_id, purpose, status, source, created_by)
        select ${session.orgId}, ${r.contactId}, purpose, 'withdrawn', 'dpdp_request', ${session.userId}
        from (select distinct on (purpose) purpose, status from contact_consents where contact_id = ${r.contactId} order by purpose, captured_at desc) last
        where last.status = 'granted' and purpose <> 'transactional'`);
    }
    const now = new Date();
    const notes = input.note ? [r.notes, input.note].filter(Boolean).join('\n') : r.notes;
    await tx.update(dpdpRequests).set({ status: 'completed', completedAt: now, notes, updatedBy: session.userId, updatedAt: now }).where(eq(dpdpRequests.id, r.id));
    setAudit({ entityId: r.id, summary: `Completed a ${r.kind.replace('_', ' ')} request` });
    return { id: r.id };
  },
);

export const rejectPrivacyRequest = action(
  { module: 'contacts', perm: 'export', input: z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(500) }), audit: { action: 'reject', entityType: 'dpdp_requests' } },
  async ({ tx, session, input, setAudit }) => {
    const r = await openRequest(tx, input.id);
    if (r.kind === 'erasure' && !can(session, 'contacts', 'approve')) throw new ActionError('Only an approver can turn down an erasure request');
    const now = new Date();
    await tx.update(dpdpRequests).set({ status: 'rejected', completedAt: now, notes: [r.notes, `Turned down: ${input.reason}`].filter(Boolean).join('\n'), updatedBy: session.userId, updatedAt: now }).where(eq(dpdpRequests.id, r.id));
    await tx
      .update(approvalRequests)
      .set({ status: 'rejected', approverId: session.userId, decidedAt: now, note: input.reason, updatedAt: now })
      .where(and(eq(approvalRequests.entityType, 'dpdp_requests'), eq(approvalRequests.entityId, r.id), eq(approvalRequests.status, 'pending')));
    setAudit({ entityId: r.id, summary: `Turned down a ${r.kind.replace('_', ' ')} request` });
    return { id: r.id };
  },
);
