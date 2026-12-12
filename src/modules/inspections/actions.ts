'use server';
// Inspection actions: schedule, fill the room checklist, complete (with photo rules for damage), sign off.
import { and, eq, isNull } from 'drizzle-orm';
import { inspections, leases, properties } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import type { Tx } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { findBaseline, inspectionScope, leaseDeposit } from './queries';
import { completeInspectionInput, createInspectionInput, saveInspectionInput, signInspectionInput } from './schema';
import {
  buildChecklist, capToDeposit, checklistFromBaseline, checklistProgress, compareInspections, DEFAULT_METERS, defaultRooms,
  KIND_LABEL, type ChecklistItem, type MeterReading,
} from './service';

async function loadEditable(tx: Tx, session: Session, id: string) {
  const [row] = await tx
    .select()
    .from(inspections)
    .where(and(eq(inspections.id, id), isNull(inspections.deletedAt), inspectionScope(session, 'edit')))
    .for('update');
  if (!row) throw new ActionError('Inspection not found, or you cannot edit it');
  return row;
}

export const createInspection = action(
  { module: 'leases', perm: 'create', input: createInspectionInput, audit: { action: 'create', entityType: 'inspections' } },
  async ({ tx, session, input, setAudit }) => {
    const [p] = await tx
      .select({ id: properties.id, bhk: properties.bhk, segment: properties.segment, furnishing: properties.furnishingInventory })
      .from(properties)
      .where(and(eq(properties.id, input.propertyId), isNull(properties.deletedAt)));
    if (!p) throw new ActionError('Property not found');
    let leaseId = input.leaseId ?? null;
    if (leaseId) {
      const [l] = await tx.select({ id: leases.id, propertyId: leases.propertyId }).from(leases).where(and(eq(leases.id, leaseId), isNull(leases.deletedAt)));
      if (!l || l.propertyId !== p.id) throw new ActionError('That lease is for a different property');
      leaseId = l.id;
    }
    let checklist: ChecklistItem[];
    let meters: MeterReading[] = [];
    const baseline = input.kind === 'move_out' ? await findBaseline(tx, { id: '00000000-0000-0000-0000-000000000000', propertyId: p.id, leaseId }) : null;
    if (baseline) {
      checklist = checklistFromBaseline(baseline.checklist);
      meters = baseline.meterReadings.map((m) => ({ meter: m.meter, reading: m.reading }));
    } else {
      checklist = buildChecklist(defaultRooms(p.bhk, p.segment !== 'residential'), p.furnishing);
      meters = DEFAULT_METERS.map((meter) => ({ meter, reading: 0 }));
    }
    const [row] = await tx
      .insert(inspections)
      .values({
        organisationId: session.orgId,
        propertyId: p.id,
        leaseId,
        kind: input.kind,
        inspectorUserId: input.inspectorUserId ?? session.userId,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
        checklist,
        meterReadings: meters,
        createdBy: session.userId,
        updatedBy: session.userId,
      })
      .returning({ id: inspections.id });
    setAudit({ summary: `${KIND_LABEL[input.kind]} inspection scheduled${baseline ? ' from the move-in list' : ''}` });
    return { id: row!.id };
  },
);

export const saveInspection = action(
  { module: 'leases', perm: 'edit', input: saveInspectionInput },
  async ({ tx, session, input }) => {
    const row = await loadEditable(tx, session, input.id);
    if (row.completedAt) throw new ActionError('This inspection is completed. Reopen it to make changes.');
    // Photos are attached by the upload route; keep any the client did not know about yet.
    const prev = new Map(row.checklist.map((i) => [`${i.room}::${i.item}`, i.mediaIds ?? []] as const));
    const checklist = input.checklist.map((i) => {
      const ids = [...new Set([...(i.mediaIds ?? []), ...(prev.get(`${i.room}::${i.item}`) ?? [])])].slice(0, 12);
      return { ...i, note: i.note || undefined, mediaIds: ids.length ? ids : undefined };
    });
    await tx.update(inspections).set({ checklist, meterReadings: input.meterReadings, updatedBy: session.userId }).where(eq(inspections.id, row.id));
    return { id: row.id, progress: checklistProgress(checklist) };
  },
);

export const completeInspection = action(
  { module: 'leases', perm: 'edit', input: completeInspectionInput, audit: { action: 'update', entityType: 'inspections' } },
  async ({ tx, session, input, setAudit }) => {
    const row = await loadEditable(tx, session, input.id);
    if (row.completedAt) throw new ActionError('Already completed');
    const prog = checklistProgress(row.checklist);
    if (prog.needPhoto > 0) {
      throw new ActionError(`Add a photo for ${prog.needPhoto === 1 ? 'the damaged or missing item' : `all ${prog.needPhoto} damaged or missing items`} before completing`);
    }
    let damagesPaise: number | null = null;
    if (row.kind === 'move_out') {
      const baseline = await findBaseline(tx, { id: row.id, propertyId: row.propertyId, leaseId: row.leaseId });
      const cmp = compareInspections(baseline, { checklist: row.checklist, meterReadings: row.meterReadings });
      const deposit = await leaseDeposit(tx, row.leaseId);
      damagesPaise = capToDeposit(input.damagesPaise ?? cmp.suggestedTotalPaise, deposit);
    }
    await tx
      .update(inspections)
      .set({ completedAt: new Date(), damagesPaise, updatedBy: session.userId })
      .where(eq(inspections.id, row.id));
    setAudit({ entityId: row.id, summary: `${KIND_LABEL[row.kind]} inspection completed, ${prog.flagged} of ${prog.total} items flagged`, changes: { damagesPaise: { from: null, to: damagesPaise } } });
    return { id: row.id, damagesPaise };
  },
);

export const reopenInspection = action(
  { module: 'leases', perm: 'edit', input: signInspectionInput.pick({ id: true }), audit: { action: 'update', entityType: 'inspections' } },
  async ({ tx, session, input, setAudit }) => {
    const row = await loadEditable(tx, session, input.id);
    if (!row.completedAt) return { id: row.id };
    await tx
      .update(inspections)
      .set({ completedAt: null, signedByTenantAt: null, signedByLandlordAt: null, updatedBy: session.userId })
      .where(eq(inspections.id, row.id));
    setAudit({ entityId: row.id, summary: 'Inspection reopened, sign-offs cleared' });
    return { id: row.id };
  },
);

export const signInspection = action(
  { module: 'leases', perm: 'edit', input: signInspectionInput, audit: { action: 'approve', entityType: 'inspections' } },
  async ({ tx, session, input, setAudit }) => {
    const row = await loadEditable(tx, session, input.id);
    if (!row.completedAt) throw new ActionError('Complete the inspection before asking for sign-off');
    const col = input.party === 'tenant' ? { signedByTenantAt: new Date() } : { signedByLandlordAt: new Date() };
    await tx.update(inspections).set({ ...col, updatedBy: session.userId }).where(eq(inspections.id, row.id));
    setAudit({ entityId: row.id, summary: `${input.party === 'tenant' ? 'Tenant' : 'Landlord'} signed the inspection report` });
    return { id: row.id, at: new Date().toISOString() };
  },
);
