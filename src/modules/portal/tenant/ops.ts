// Tenant portal writes: raise a repair, answer a renewal. Plain functions taking the viewer, so tests can call them.
import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg, type Tx } from '@/db/client';
import { leases, maintenanceRequests, tasks } from '@/db/schema';
import { writeAudit } from '@/lib/audit';
import { notify } from '@/modules/tasks/notify';
import { recordActivity } from '@/modules/timeline/write';
import { myLeaseIds } from './queries';
import { canAnswerRenewal, renewalStatusFor, type RenewalAnswer } from './service';
import type { PortalViewer } from './viewer';

export class PortalError extends Error {}

export const raiseRepairInput = z.object({
  leaseId: z.uuid(),
  title: z.string().trim().min(3, 'Say what needs fixing').max(140),
  description: z.string().trim().max(2000).optional(),
  category: z.enum(['plumbing', 'electrical', 'appliance', 'carpentry', 'painting', 'pest', 'society', 'other']).default('other'),
  priority: z.enum(['normal', 'high', 'urgent']).default('normal'),
});
export type RaiseRepairInput = z.input<typeof raiseRepairInput>;

async function leaseFor(tx: Tx, v: PortalViewer, leaseId: string) {
  const mine = await myLeaseIds(tx, v.contactId);
  if (!mine.includes(leaseId)) throw new PortalError('That lease is not on your account');
  const [l] = await tx
    .select({ id: leases.id, code: leases.code, propertyId: leases.propertyId, status: leases.status, renewalStatus: leases.renewalStatus, agentUserId: leases.agentUserId, createdBy: leases.createdBy })
    .from(leases)
    .where(and(eq(leases.id, leaseId), isNull(leases.deletedAt)))
    .for('update')
    .limit(1);
  if (!l) throw new PortalError('That lease is not on your account');
  return l;
}

export async function raiseRepairFor(v: PortalViewer, raw: RaiseRepairInput): Promise<{ id: string; ref: string }> {
  const input = raiseRepairInput.parse(raw);
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const l = await leaseFor(tx, v, input.leaseId);
    if (l.status !== 'active' && l.status !== 'notice_period') throw new PortalError('Repairs can be raised only on a running lease');
    const owner = l.agentUserId ?? l.createdBy ?? null;
    const [row] = await tx
      .insert(maintenanceRequests)
      .values({
        organisationId: v.orgId,
        propertyId: l.propertyId,
        leaseId: l.id,
        title: input.title,
        description: input.description || null,
        category: input.category,
        priority: input.priority,
        raisedByContactId: v.contactId,
        assignedUserId: owner,
        visibleToTenant: true,
        visibleToLandlord: true,
      })
      .returning({ id: maintenanceRequests.id });
    const ref = `MR-${row!.id.replace(/-/g, '').slice(-5).toUpperCase()}`;
    await writeAudit(tx, { orgId: v.orgId, actorType: 'portal_user', actorId: v.portalUserId, action: 'create', entityType: 'maintenance_requests', entityId: row!.id, summary: `Tenant raised ${ref}: ${input.title}` });
    await recordActivity(tx, {
      orgId: v.orgId, type: 'lease_event', subjectType: 'lease', subjectId: l.id, contactId: v.contactId, title: `Repair raised by tenant: ${input.title}`,
      body: input.description ?? null, refTable: 'maintenance_requests', refId: row!.id, meta: { ref, priority: input.priority, via: 'tenant_portal' },
    });
    if (owner) {
      await notify(tx, {
        orgId: v.orgId, userId: owner, type: 'maintenance.raised', title: `${ref}: ${input.title}`, body: `Raised by the tenant on ${l.code}`,
        url: '/app/maintenance', entityType: 'maintenance_requests', entityId: row!.id, tone: input.priority === 'urgent' ? 'warning' : 'info',
      });
    }
    return { id: row!.id, ref };
  });
}

export async function answerRenewalFor(v: PortalViewer, leaseId: string, answer: RenewalAnswer, note?: string): Promise<{ renewalStatus: string }> {
  const cleanNote = note?.trim().slice(0, 500) || null;
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const l = await leaseFor(tx, v, leaseId);
    if (!canAnswerRenewal(l.status, l.renewalStatus, answer)) throw new PortalError(answer === 'renew' ? 'We already have your renewal request' : 'This lease is not in its renewal window');
    const to = renewalStatusFor(answer);
    await tx.update(leases).set({ renewalStatus: to }).where(eq(leases.id, l.id));
    const title = answer === 'renew' ? 'Tenant wants to renew' : 'Tenant plans to move out';
    await writeAudit(tx, {
      orgId: v.orgId, actorType: 'portal_user', actorId: v.portalUserId, action: 'update', entityType: 'leases', entityId: l.id,
      summary: `${l.code}: ${title.toLowerCase()}`, changes: { renewalStatus: { from: l.renewalStatus, to } },
    });
    await recordActivity(tx, {
      orgId: v.orgId, type: 'lease_event', subjectType: 'lease', subjectId: l.id, contactId: v.contactId, title, body: cleanNote, meta: { via: 'tenant_portal', answer },
    });
    const owner = l.agentUserId ?? l.createdBy;
    if (owner) {
      await tx.insert(tasks).values({
        organisationId: v.orgId, type: 'follow_up', title: answer === 'renew' ? `Renewal terms for ${l.code}` : `Plan move-out for ${l.code}`,
        description: cleanNote, assigneeId: owner, leaseId: l.id, contactId: v.contactId, dueAt: new Date(Date.now() + 24 * 3_600_000), priority: 'high', source: 'tenant_portal',
      });
      await notify(tx, { orgId: v.orgId, userId: owner, type: 'lease.renewal_answer', title: `${l.code}: ${title.toLowerCase()}`, body: cleanNote, url: `/app/leases/${l.code}`, entityType: 'leases', entityId: l.id });
    }
    return { renewalStatus: to };
  });
}
