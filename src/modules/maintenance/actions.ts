'use server';
// Maintenance actions: raise, assign and quote, move through the status flow, record the owner's approval.
import { and, eq, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { contacts, leases, maintenanceRequests, properties, users } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { formatINR } from '@/lib/format';
import { can } from '@/lib/rbac';
import { notify } from '@/modules/tasks/notify';
import { getRequest, maintenanceScope, refOf } from './queries';
import { approveRequestInput, createRequestInput, moveRequestInput, updateRequestInput } from './schema';
import { needsOwnerApproval, STATUS_LABEL, validateTransition, type MaintenanceStatus } from './service';
import type { MaintenanceDetail } from './types';
import type { Tx } from '@/db/client';
import type { Session } from '@/lib/auth/types';

export async function fetchRequest(id: string): Promise<MaintenanceDetail | null> {
  const session = await requireSession();
  if (!can(session, 'maintenance', 'view') || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getRequest(tx, session, id));
}

async function loadEditable(tx: Tx, session: Session, id: string) {
  const [row] = await tx
    .select()
    .from(maintenanceRequests)
    .where(and(eq(maintenanceRequests.id, id), isNull(maintenanceRequests.deletedAt), maintenanceScope(session, 'edit')))
    .for('update');
  if (!row) throw new ActionError('Request not found, or you cannot edit it');
  return row;
}

export const createRequest = action(
  { module: 'maintenance', perm: 'create', input: createRequestInput, audit: { action: 'create', entityType: 'maintenance_requests' } },
  async ({ tx, session, input, setAudit }) => {
    const [p] = await tx.select({ id: properties.id }).from(properties).where(and(eq(properties.id, input.propertyId), isNull(properties.deletedAt)));
    if (!p) throw new ActionError('Property not found');
    let leaseId = input.leaseId ?? null;
    if (!leaseId) {
      const [l] = await tx
        .select({ id: leases.id })
        .from(leases)
        .where(and(eq(leases.propertyId, p.id), isNull(leases.deletedAt), sql`${leases.status}::text in ('active','notice_period')`))
        .limit(1);
      leaseId = l?.id ?? null;
    }
    if (input.raisedByContactId) {
      const [c] = await tx.select({ id: contacts.id }).from(contacts).where(eq(contacts.id, input.raisedByContactId));
      if (!c) throw new ActionError('Contact not found');
    }
    const [row] = await tx
      .insert(maintenanceRequests)
      .values({
        organisationId: session.orgId, propertyId: p.id, leaseId, title: input.title, description: input.description || null,
        category: input.category, priority: input.priority, raisedByContactId: input.raisedByContactId ?? null,
        assignedUserId: session.userId, visibleToTenant: input.visibleToTenant, visibleToLandlord: input.visibleToLandlord,
        createdBy: session.userId, updatedBy: session.userId,
      })
      .returning({ id: maintenanceRequests.id });
    setAudit({ summary: `Raised: ${input.title}` });
    return { id: row!.id, ref: refOf(row!.id) };
  },
);

export const updateRequest = action(
  { module: 'maintenance', perm: 'edit', input: updateRequestInput, audit: { action: 'update', entityType: 'maintenance_requests' } },
  async ({ tx, session, input, setAudit }) => {
    const row = await loadEditable(tx, session, input.id);
    const patch: Partial<typeof maintenanceRequests.$inferInsert> = {};
    const said: string[] = [];
    if (input.assignedUserId !== undefined && input.assignedUserId !== row.assignedUserId) {
      if (input.assignedUserId) {
        const [u] = await tx.select({ id: users.id, name: users.fullName }).from(users).where(and(eq(users.id, input.assignedUserId), isNull(users.deletedAt)));
        if (!u) throw new ActionError('That person is not in your team');
        said.push(`assigned to ${u.name}`);
        if (u.id !== session.userId) {
          await notify(tx, {
            orgId: session.orgId, userId: u.id, type: 'maintenance_assigned', title: `Maintenance assigned: ${row.title}`,
            body: `${refOf(row.id)}, ${row.priority} priority`, url: `/app/maintenance?id=${row.id}`, entityType: 'maintenance_request', entityId: row.id,
          });
        }
      } else said.push('unassigned');
      patch.assignedUserId = input.assignedUserId ?? null;
    }
    if (input.vendorContactId !== undefined && input.vendorContactId !== row.vendorContactId) {
      if (input.vendorContactId) {
        const [v] = await tx.select({ id: contacts.id, name: sql<string>`coalesce(${contacts.companyName}, ${contacts.fullName})` }).from(contacts).where(eq(contacts.id, input.vendorContactId));
        if (!v) throw new ActionError('Vendor not found');
        said.push(`vendor ${v.name}`);
      } else said.push('vendor removed');
      patch.vendorContactId = input.vendorContactId ?? null;
    }
    if (input.estimatePaise !== undefined && input.estimatePaise !== row.estimatePaise) {
      patch.estimatePaise = input.estimatePaise ?? null;
      said.push(input.estimatePaise === null ? 'estimate cleared' : `estimate ${formatINR(input.estimatePaise)}`);
      // A new, higher estimate needs fresh approval.
      if (row.ownerApprovedAt && input.estimatePaise !== null && row.estimatePaise !== null && input.estimatePaise > row.estimatePaise) patch.ownerApprovedAt = null;
    }
    if (input.actualCostPaise !== undefined && input.actualCostPaise !== row.actualCostPaise) {
      patch.actualCostPaise = input.actualCostPaise ?? null;
      said.push(input.actualCostPaise === null ? 'final bill cleared' : `final bill ${formatINR(input.actualCostPaise)}`);
    }
    if (input.costBorneBy !== undefined && input.costBorneBy !== row.costBorneBy) {
      patch.costBorneBy = input.costBorneBy ?? null;
      said.push(input.costBorneBy ? `paid by ${input.costBorneBy}` : 'payer cleared');
    }
    if (input.priority && input.priority !== row.priority) {
      patch.priority = input.priority;
      said.push(`priority ${input.priority}`);
    }
    if (input.visibleToTenant !== undefined && input.visibleToTenant !== row.visibleToTenant) {
      patch.visibleToTenant = input.visibleToTenant;
      said.push(input.visibleToTenant ? 'shown to tenant' : 'hidden from tenant');
    }
    if (input.visibleToLandlord !== undefined && input.visibleToLandlord !== row.visibleToLandlord) {
      patch.visibleToLandlord = input.visibleToLandlord;
      said.push(input.visibleToLandlord ? 'shown to landlord' : 'hidden from landlord');
    }
    if (!said.length) return { id: row.id, changed: false };
    await tx.update(maintenanceRequests).set({ ...patch, updatedBy: session.userId }).where(eq(maintenanceRequests.id, row.id));
    setAudit({ entityId: row.id, summary: said.join(', ').replace(/^./, (c) => c.toUpperCase()) });
    return { id: row.id, changed: true };
  },
);

export const moveRequest = action(
  { module: 'maintenance', perm: 'edit', input: moveRequestInput, audit: { action: 'update', entityType: 'maintenance_requests' } },
  async ({ tx, session, input, setAudit }) => {
    const row = await loadEditable(tx, session, input.id);
    const from = row.status as MaintenanceStatus;
    const err = validateTransition({ status: from, estimatePaise: row.estimatePaise, ownerApprovedAt: row.ownerApprovedAt, actualCostPaise: row.actualCostPaise }, input.to);
    if (err) throw new ActionError(err);
    await tx
      .update(maintenanceRequests)
      .set({
        status: input.to,
        resolvedAt: input.to === 'resolved' ? new Date() : input.to === 'in_progress' || input.to === 'open' ? null : row.resolvedAt,
        updatedBy: session.userId,
      })
      .where(eq(maintenanceRequests.id, row.id));
    setAudit({
      entityId: row.id,
      summary: `${STATUS_LABEL[from]} to ${STATUS_LABEL[input.to]}${input.note ? `: ${input.note}` : ''}`,
      changes: { status: { from, to: input.to } },
    });
    return { id: row.id, status: input.to };
  },
);

/** Records that the owner approved the estimate (by call, WhatsApp or in person) and starts the work if it had not started. */
export const recordOwnerApproval = action(
  { module: 'maintenance', perm: 'edit', input: approveRequestInput, audit: { action: 'approve', entityType: 'maintenance_requests' } },
  async ({ tx, session, input, setAudit }) => {
    const row = await loadEditable(tx, session, input.id);
    if (row.estimatePaise === null) throw new ActionError('Add an estimate first');
    if (!needsOwnerApproval(row.estimatePaise, row.ownerApprovedAt)) throw new ActionError('This estimate does not need the owner’s approval');
    const starts = ['open', 'acknowledged', 'awaiting_owner_approval'].includes(row.status);
    const to: MaintenanceStatus = starts ? 'in_progress' : (row.status as MaintenanceStatus);
    await tx
      .update(maintenanceRequests)
      .set({ ownerApprovedAt: new Date(), status: to, updatedBy: session.userId })
      .where(eq(maintenanceRequests.id, row.id));
    setAudit({ entityId: row.id, summary: `Owner approved ${formatINR(row.estimatePaise)}${to !== row.status ? ', work started' : ''}` });
    return { id: row.id, status: to };
  },
);
