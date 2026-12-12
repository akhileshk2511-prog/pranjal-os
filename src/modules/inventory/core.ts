// Server side of inventory: unit reads, holds, release and booking hooks. All functions take an org-scoped
// transaction (withOrg) so RLS applies. Live changes go out on `org:{orgId}:project:{projectId}` after commit.
import 'server-only';
import { and, eq, isNull, lte, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { floors, leads, contacts, towers, unitHolds, units, users } from '@/db/schema';
import { publish, type Topic } from '@/lib/realtime/server';
import { effectiveStatus, type UnitStatus } from './service';

export const projectTopic = (orgId: string, projectId: string): Topic => `org:${orgId}:project:${projectId}`;
export const projectPresenceTopic = (projectId: string): Topic => `presence:project:${projectId}`;

/** What the grid needs to repaint one cell. */
export interface UnitChange {
  id: string;
  projectId: string;
  status: UnitStatus;
  holdExpiresAt: string | null;
  holdByUserId: string | null;
  holdByName: string | null;
  version: number;
}

export interface UnitDetail {
  id: string;
  projectId: string;
  towerId: string;
  towerName: string;
  floorNumber: number;
  unitNumber: string;
  bhk: number | null;
  unitType: string | null;
  carpetSqft: number | null;
  builtUpSqft: number | null;
  facing: string | null;
  view: string | null;
  plcKeys: string[];
  pricingSchemeId: string | null;
  status: UnitStatus;
  holdByUserId: string | null;
  holdByName: string | null;
  holdLeadId: string | null;
  holdLeadCode: string | null;
  holdLeadName: string | null;
  holdExpiresAt: string | null;
  version: number;
}

const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

export async function getUnit(tx: Tx, unitId: string, opts: { forUpdate?: boolean } = {}): Promise<UnitDetail | null> {
  if (opts.forUpdate) {
    await tx.select({ id: units.id }).from(units).where(and(eq(units.id, unitId), isNull(units.deletedAt))).for('update');
  }
  const [r] = await tx
    .select({
      id: units.id,
      projectId: units.projectId,
      towerId: units.towerId,
      towerName: towers.name,
      floorNumber: floors.number,
      unitNumber: units.unitNumber,
      bhk: units.bhk,
      unitType: units.unitType,
      carpetSqft: units.carpetSqft,
      builtUpSqft: units.builtUpSqft,
      facing: units.facing,
      view: units.view,
      plcKeys: units.plcKeys,
      pricingSchemeId: units.pricingSchemeId,
      status: units.status,
      holdByUserId: units.holdByUserId,
      holdByName: users.fullName,
      holdLeadId: units.holdLeadId,
      holdLeadCode: leads.code,
      holdLeadName: contacts.fullName,
      holdExpiresAt: units.holdExpiresAt,
      version: units.version,
    })
    .from(units)
    .innerJoin(towers, eq(towers.id, units.towerId))
    .innerJoin(floors, eq(floors.id, units.floorId))
    .leftJoin(users, eq(users.id, units.holdByUserId))
    .leftJoin(leads, eq(leads.id, units.holdLeadId))
    .leftJoin(contacts, eq(contacts.id, leads.contactId))
    .where(and(eq(units.id, unitId), isNull(units.deletedAt)))
    .limit(1);
  if (!r) return null;
  return { ...r, carpetSqft: r.carpetSqft === null ? null : Number(r.carpetSqft), builtUpSqft: r.builtUpSqft === null ? null : Number(r.builtUpSqft), holdExpiresAt: iso(r.holdExpiresAt), status: r.status as UnitStatus };
}

function change(u: { id: string; projectId: string; status: string; holdExpiresAt: Date | string | null; holdByUserId: string | null; version: number }, holdByName: string | null = null): UnitChange {
  return { id: u.id, projectId: u.projectId, status: u.status as UnitStatus, holdExpiresAt: iso(u.holdExpiresAt), holdByUserId: u.holdByUserId, holdByName, version: u.version };
}

const cleared = { status: 'available' as const, holdByUserId: null, holdLeadId: null, holdExpiresAt: null };

/**
 * Releases the live hold on a unit. reason: 'manual' | 'expired' | 'booked'.
 * With expectVersion the release only happens if nobody changed the unit since (used by the expiry job).
 */
export async function releaseHold(
  tx: Tx,
  unitId: string,
  reason: 'manual' | 'expired' | 'booked' | 'cancelled' = 'manual',
  opts: { onlyIfExpired?: boolean; nextStatus?: UnitStatus } = {},
): Promise<{ change: UnitChange; holderId: string | null } | null> {
  const conds = [eq(units.id, unitId), eq(units.status, 'hold'), isNull(units.deletedAt)];
  if (opts.onlyIfExpired) conds.push(lte(units.holdExpiresAt, sql`now()`));
  const [before] = await tx.select({ holder: units.holdByUserId }).from(units).where(and(...conds)).for('update');
  if (!before) return null;
  const [u] = await tx
    .update(units)
    .set({ ...cleared, status: opts.nextStatus ?? 'available', version: sql`${units.version} + 1`, updatedAt: sql`now()` })
    .where(and(...conds))
    .returning();
  if (!u) return null;
  await tx
    .update(unitHolds)
    .set({ releasedAt: sql`now()`, releaseReason: reason })
    .where(and(eq(unitHolds.unitId, unitId), isNull(unitHolds.releasedAt)));
  return { change: change(u), holderId: before.holder };
}

/** Releases every hold in a project (or the org) whose expiry has passed. Returns what changed. */
export async function releaseExpiredHolds(tx: Tx, projectId?: string): Promise<{ change: UnitChange; holderId: string | null; unitNumber: string }[]> {
  const conds = [eq(units.status, 'hold'), lte(units.holdExpiresAt, sql`now()`), isNull(units.deletedAt)];
  if (projectId) conds.push(eq(units.projectId, projectId));
  const due = await tx.select({ id: units.id, unitNumber: units.unitNumber }).from(units).where(and(...conds)).limit(500);
  const out: { change: UnitChange; holderId: string | null; unitNumber: string }[] = [];
  for (const d of due) {
    const r = await releaseHold(tx, d.id, 'expired', { onlyIfExpired: true });
    if (r) out.push({ ...r, unitNumber: d.unitNumber });
  }
  return out;
}

/**
 * Called by the booking engine inside its transaction. Accepts an available unit, or one held for the same lead
 * (or held by anyone when leadId is null and the caller already checked). Bumps the version.
 */
export async function markBooked(
  tx: Tx,
  unitId: string,
  opts: { leadId?: string | null; status?: 'booked' | 'sold'; expectVersion?: number } = {},
): Promise<UnitChange> {
  const u = await getUnit(tx, unitId, { forUpdate: true });
  if (!u) throw new Error('Unit not found');
  if (opts.expectVersion !== undefined && u.version !== opts.expectVersion) throw new Error('This unit changed a moment ago. Refresh and try again.');
  const s = effectiveStatus(u);
  if (s === 'hold' && u.holdLeadId && opts.leadId && u.holdLeadId !== opts.leadId) throw new Error('This unit is held for another client');
  if (s !== 'available' && s !== 'hold') throw new Error(`This unit is already ${s.replace('_', ' ')}`);
  if (u.status === 'hold') await tx.update(unitHolds).set({ releasedAt: sql`now()`, releaseReason: 'booked' }).where(and(eq(unitHolds.unitId, unitId), isNull(unitHolds.releasedAt)));
  const [row] = await tx
    .update(units)
    .set({ ...cleared, status: opts.status ?? 'booked', version: sql`${units.version} + 1`, updatedAt: sql`now()` })
    .where(eq(units.id, unitId))
    .returning();
  return change(row!);
}

/** Publish after the transaction commits (wrap in after() from next/server inside actions). */
export async function publishUnitChanges(orgId: string, changes: UnitChange[]): Promise<void> {
  const byProject = new Map<string, UnitChange[]>();
  for (const c of changes) byProject.set(c.projectId, [...(byProject.get(c.projectId) ?? []), c]);
  for (const [projectId, list] of byProject) await publish(projectTopic(orgId, projectId), 'units.changed', { units: list });
}

/** Booking cancelled: puts a booked unit back on sale. */
export async function releaseBooked(tx: Tx, unitId: string): Promise<UnitChange | null> {
  const [row] = await tx
    .update(units)
    .set({ ...cleared, version: sql`${units.version} + 1`, updatedAt: sql`now()` })
    .where(and(eq(units.id, unitId), eq(units.status, 'booked'), isNull(units.deletedAt)))
    .returning();
  return row ? change(row) : null;
}
