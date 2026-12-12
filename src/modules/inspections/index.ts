// Public interface of the inspections module for other lanes (deposits in particular).
//
// Deposit refund flow (lane M9-A):
//   const s = await deductionSuggestion(tx, leaseId);
//   if (s?.moveOut.completed) prefill the deduction with s.agreedDamagesPaise ?? s.suggestedTotalPaise,
//   and list s.items as the reasons (each has photos on the inspection page, linked by s.moveOut.href).
import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { findBaseline, leaseDeposit } from './queries';
import { capToDeposit, compareInspections, type ChecklistItem, type Condition, type MeterReading } from './service';

export { compareInspections, capToDeposit, DEFAULT_RATES_PAISE } from './service';
export type { ChecklistItem, Comparison, Condition, ItemDifference, MeterReading } from './service';

export interface DeductionItem {
  room: string;
  item: string;
  before: Condition | null;
  after: Condition;
  note?: string;
  photoCount: number;
  suggestedPaise: number;
}

export interface DeductionSuggestion {
  leaseId: string;
  moveIn: { id: string; completedAt: string | null } | null;
  moveOut: { id: string; completed: boolean; completedAt: string | null; href: string };
  items: DeductionItem[];
  meters: { meter: string; before: number | null; after: number; used: number | null }[];
  /** Sum of suggested item deductions, capped at the lease deposit. */
  suggestedTotalPaise: number;
  /** What the inspector agreed when completing the move-out (already capped). Null until completed. */
  agreedDamagesPaise: number | null;
}

/**
 * Compares the latest move-out inspection on a lease with its move-in and suggests deposit deductions.
 * Runs in the caller's org-scoped transaction. Returns null when the lease has no move-out inspection yet.
 */
export async function deductionSuggestion(tx: Tx, leaseId: string): Promise<DeductionSuggestion | null> {
  const [out] = (await tx.execute<{
    id: string; property_id: string; completed_at: string | null; damages_paise: string | null; checklist: ChecklistItem[]; meter_readings: MeterReading[];
  }>(sql`
    select id, property_id, completed_at, damages_paise, checklist, meter_readings from inspections
    where lease_id = ${leaseId} and kind = 'move_out' and deleted_at is null
    order by (completed_at is not null) desc, created_at desc limit 1`)) as unknown as {
    id: string; property_id: string; completed_at: string | null; damages_paise: string | null; checklist: ChecklistItem[]; meter_readings: MeterReading[];
  }[];
  if (!out) return null;
  const baseline = await findBaseline(tx, { id: out.id, propertyId: out.property_id, leaseId });
  const cmp = compareInspections(baseline, { checklist: out.checklist, meterReadings: out.meter_readings });
  const deposit = await leaseDeposit(tx, leaseId);
  return {
    leaseId,
    moveIn: baseline ? { id: baseline.id, completedAt: baseline.completedAt } : null,
    moveOut: { id: out.id, completed: !!out.completed_at, completedAt: out.completed_at ? new Date(out.completed_at).toISOString() : null, href: `/app/inspections/${out.id}` },
    items: cmp.differences.map((d) => ({ room: d.room, item: d.item, before: d.before, after: d.after, note: d.note, photoCount: d.mediaIds.length, suggestedPaise: d.suggestedPaise })),
    meters: cmp.meters,
    suggestedTotalPaise: capToDeposit(cmp.suggestedTotalPaise, deposit),
    agreedDamagesPaise: out.damages_paise === null ? null : Number(out.damages_paise),
  };
}

/** Inspections on a lease, newest first, for the lease record. */
export async function leaseInspections(tx: Tx, leaseId: string): Promise<{ id: string; kind: string; completedAt: string | null; href: string }[]> {
  const rows = (await tx.execute<{ id: string; kind: string; completed_at: string | null }>(sql`
    select id, kind, completed_at from inspections where lease_id = ${leaseId} and deleted_at is null order by created_at desc`)) as unknown as {
    id: string; kind: string; completed_at: string | null;
  }[];
  return rows.map((r) => ({ id: r.id, kind: r.kind, completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null, href: `/app/inspections/${r.id}` }));
}
