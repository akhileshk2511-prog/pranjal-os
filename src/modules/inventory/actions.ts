'use server';
// Unit grid actions: hold (with countdown and auto release), extend, release, manual status, focus presence.
import { after } from 'next/server';
import { and, eq, gt, ilike, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { contacts, leads, unitHolds, units } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { enqueue } from '@/lib/jobs';
import { publish } from '@/lib/realtime/server';
import { can, scopeFor, scopeWhere } from '@/lib/rbac';
import { getUnit, projectTopic, publishUnitChanges, releaseExpiredHolds, releaseHold, type UnitChange, type UnitDetail } from './core';
import {
  canHold, extendExpiry, holdExpiry, holdLimitMin, holdLabel, manualMoves, MAX_ACTIVE_HOLDS_PER_USER, UNIT_STATUS_LABEL, type UnitStatus,
} from './service';

const uuid = z.string().uuid();

// ---------- reads ----------

export async function fetchUnit(unitId: string): Promise<UnitDetail | null> {
  const session = await requireSession();
  if (!can(session, 'units', 'view') || !uuid.safeParse(unitId).success) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getUnit(tx, unitId));
}

export interface LeadOption {
  id: string;
  code: string;
  name: string;
}

/** Leads the user may hold a unit for (their own for agents), by code or name. */
export async function searchHoldLeads(q: string): Promise<LeadOption[]> {
  const session = await requireSession();
  if (!can(session, 'leads', 'view')) return [];
  const term = q.trim().slice(0, 60);
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const scope = scopeWhere(session, 'leads', 'view', leads.ownerUserId);
    const like = `%${term.replace(/[%_]/g, '')}%`;
    const rows = await tx
      .select({ id: leads.id, code: leads.code, name: contacts.fullName })
      .from(leads)
      .innerJoin(contacts, eq(contacts.id, leads.contactId))
      .where(and(isNull(leads.deletedAt), scope, term ? or(ilike(leads.code, like), ilike(contacts.fullName, like)) : undefined))
      .orderBy(sql`${leads.lastActivityAt} desc nulls last`)
      .limit(8);
    return rows;
  });
}

// ---------- writes ----------

const holdInput = z.object({
  unitId: uuid,
  leadId: uuid.nullish(),
  minutes: z.number().int().min(5).max(72 * 60),
  expectVersion: z.number().int().optional(),
});

export const holdUnit = action(
  { module: 'deals', perm: 'create', input: holdInput, audit: { action: 'update', entityType: 'units' } },
  async ({ tx, session, input, scope, setAudit }): Promise<UnitChange> => {
    const limit = holdLimitMin(scope);
    if (input.minutes > limit) throw new ActionError(`You can hold a unit for up to ${holdLabel(limit)}`);
    const u = await getUnit(tx, input.unitId, { forUpdate: true });
    if (!u) throw new ActionError('Unit not found');
    if (input.expectVersion !== undefined && u.version !== input.expectVersion && u.status !== 'available') {
      throw new ActionError('This unit changed a moment ago. Look again before holding it.');
    }
    const ok = canHold(u);
    if (!ok.ok) throw new ActionError(ok.error);
    if (u.status === 'hold') await releaseHold(tx, u.id, 'expired'); // expired but not yet swept
    const [{ n } = { n: 0 }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(units)
      .where(and(eq(units.holdByUserId, session.userId), eq(units.status, 'hold'), gt(units.holdExpiresAt, sql`now()`), isNull(units.deletedAt)));
    if (n >= MAX_ACTIVE_HOLDS_PER_USER) throw new ActionError(`You already hold ${n} units. Release one first.`);
    if (input.leadId) {
      const [lead] = await tx.select({ id: leads.id }).from(leads).where(and(eq(leads.id, input.leadId), isNull(leads.deletedAt), scopeWhere(session, 'leads', 'view', leads.ownerUserId))).limit(1);
      if (!lead) throw new ActionError('Pick one of your leads');
    }
    const expiresAt = holdExpiry(new Date(), input.minutes);
    const [row] = await tx
      .update(units)
      .set({ status: 'hold', holdByUserId: session.userId, holdLeadId: input.leadId ?? null, holdExpiresAt: expiresAt, version: sql`${units.version} + 1` })
      .where(and(eq(units.id, u.id), eq(units.status, 'available')))
      .returning();
    if (!row) throw new ActionError('Someone else just took this unit');
    const [hold] = await tx
      .insert(unitHolds)
      .values({ organisationId: session.orgId, createdBy: session.userId, unitId: u.id, leadId: input.leadId ?? null, userId: session.userId, expiresAt })
      .returning({ id: unitHolds.id });
    setAudit({ entityId: u.id, summary: `Held ${u.towerName} ${u.unitNumber} for ${holdLabel(input.minutes)}` });
    const ch: UnitChange = {
      id: row.id, projectId: row.projectId, status: 'hold', holdExpiresAt: expiresAt.toISOString(), holdByUserId: session.userId, holdByName: session.fullName, version: row.version,
    };
    after(async () => {
      await publishUnitChanges(session.orgId, [ch]);
      await enqueue('unit.hold.expire', { orgId: session.orgId, unitId: u.id, holdId: hold!.id }, { startAfter: expiresAt });
    });
    return ch;
  },
);

export const extendHold = action(
  { module: 'deals', perm: 'create', input: z.object({ unitId: uuid, minutes: z.number().int().min(5).max(72 * 60) }), audit: { action: 'update', entityType: 'units' } },
  async ({ tx, session, input, scope, setAudit }): Promise<UnitChange> => {
    const u = await getUnit(tx, input.unitId, { forUpdate: true });
    if (!u || u.status !== 'hold' || !u.holdExpiresAt || new Date(u.holdExpiresAt) <= new Date()) throw new ActionError('This hold has ended');
    if (u.holdByUserId !== session.userId && scope === 'own') throw new ActionError('Only the person holding it, or a manager, can extend this hold');
    const expiresAt = extendExpiry(new Date(u.holdExpiresAt), new Date(), input.minutes, holdLimitMin(scope));
    const [row] = await tx
      .update(units)
      .set({ holdExpiresAt: expiresAt, version: sql`${units.version} + 1` })
      .where(and(eq(units.id, u.id), eq(units.status, 'hold')))
      .returning();
    const [hold] = await tx
      .update(unitHolds)
      .set({ expiresAt })
      .where(and(eq(unitHolds.unitId, u.id), isNull(unitHolds.releasedAt)))
      .returning({ id: unitHolds.id });
    setAudit({ entityId: u.id, summary: `Extended the hold on ${u.towerName} ${u.unitNumber}` });
    const ch: UnitChange = { id: u.id, projectId: u.projectId, status: 'hold', holdExpiresAt: expiresAt.toISOString(), holdByUserId: u.holdByUserId, holdByName: u.holdByName, version: row!.version };
    after(async () => {
      await publishUnitChanges(session.orgId, [ch]);
      if (hold) await enqueue('unit.hold.expire', { orgId: session.orgId, unitId: u.id, holdId: hold.id }, { startAfter: expiresAt });
    });
    return ch;
  },
);

export const releaseUnitHold = action(
  { module: 'deals', perm: 'create', input: z.object({ unitId: uuid }), audit: { action: 'update', entityType: 'units' } },
  async ({ tx, session, input, scope, setAudit }): Promise<UnitChange> => {
    const u = await getUnit(tx, input.unitId, { forUpdate: true });
    if (!u || u.status !== 'hold') throw new ActionError('This unit is not on hold');
    if (u.holdByUserId !== session.userId && scope === 'own') throw new ActionError('Only the person holding it, or a manager, can release this hold');
    const r = await releaseHold(tx, u.id, 'manual');
    if (!r) throw new ActionError('This unit is not on hold');
    setAudit({ entityId: u.id, summary: `Released the hold on ${u.towerName} ${u.unitNumber}` });
    after(() => publishUnitChanges(session.orgId, [r.change]));
    return r.change;
  },
);

export const setUnitStatus = action(
  {
    module: 'units',
    perm: 'edit',
    input: z.object({ unitId: uuid, status: z.enum(['available', 'blocked', 'not_released']) }),
    audit: { action: 'update', entityType: 'units' },
  },
  async ({ tx, session, input, setAudit }): Promise<UnitChange> => {
    const u = await getUnit(tx, input.unitId, { forUpdate: true });
    if (!u) throw new ActionError('Unit not found');
    if (!manualMoves(u.status).includes(input.status)) throw new ActionError(`A unit that is ${UNIT_STATUS_LABEL[u.status].toLowerCase()} cannot be marked ${UNIT_STATUS_LABEL[input.status].toLowerCase()} here`);
    const [row] = await tx.update(units).set({ status: input.status, version: sql`${units.version} + 1` }).where(eq(units.id, u.id)).returning();
    setAudit({ entityId: u.id, summary: `${u.towerName} ${u.unitNumber}: ${UNIT_STATUS_LABEL[u.status]} to ${UNIT_STATUS_LABEL[input.status as UnitStatus]}`, changes: { status: { from: u.status, to: input.status } } });
    const ch: UnitChange = { id: u.id, projectId: u.projectId, status: input.status, holdExpiresAt: null, holdByUserId: null, holdByName: null, version: row!.version };
    after(() => publishUnitChanges(session.orgId, [ch]));
    return ch;
  },
);

/** Tells other viewers which unit this person has open (null when they close it). Fire and forget. */
export async function focusUnit(projectId: string, unitId: string | null): Promise<void> {
  const session = await requireSession();
  if (!scopeFor(session, 'units', 'view') || !uuid.safeParse(projectId).success || (unitId !== null && !uuid.safeParse(unitId).success)) return;
  await publish(projectTopic(session.orgId, projectId), 'unit.focus', { userId: session.userId, name: session.fullName, unitId });
}

/** Called by an open grid when a countdown reaches zero, so the unit goes back on sale at once on every screen. */
export async function sweepExpired(projectId: string): Promise<number> {
  const session = await requireSession();
  if (!scopeFor(session, 'units', 'view') || !uuid.safeParse(projectId).success) return 0;
  const released = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => releaseExpiredHolds(tx, projectId));
  if (released.length) after(() => publishUnitChanges(session.orgId, released.map((r) => r.change)));
  return released.length;
}
