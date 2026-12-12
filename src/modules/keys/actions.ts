'use server';
// Key register actions: add a key set, move it (check out, check in, hand over, return to owner, lost), reads for pickers.
import { and, eq, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { keyMovements, properties, propertyKeys } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { keyHistory, keyScope, searchContacts } from './queries';
import { createKeyInput, moveKeyInput } from './schema';
import { ACTION_LABEL, applyMove, validateMove, type HolderType, type KeyStatus } from './service';
import type { KeyMovementRow } from './types';

export async function fetchKeyHistory(keyId: string): Promise<KeyMovementRow[]> {
  const session = await requireSession();
  if (!can(session, 'keys', 'view') || !/^[0-9a-f-]{36}$/i.test(keyId)) return [];
  return (await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => keyHistory(tx, session, keyId))) ?? [];
}

export async function findContacts(q: string, role?: 'vendor' | 'tenant' | 'owner' | 'landlord'): Promise<{ id: string; name: string; sub: string | null }[]> {
  const session = await requireSession();
  if (typeof q !== 'string' || !(can(session, 'keys', 'view') || can(session, 'maintenance', 'view'))) return [];
  const r = role && ['vendor', 'tenant', 'owner', 'landlord'].includes(role) ? role : undefined;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => searchContacts(tx, q, r));
}

export const createKey = action(
  { module: 'keys', perm: 'create', input: createKeyInput, audit: { action: 'create', entityType: 'property_keys' } },
  async ({ tx, session, input, setAudit }) => {
    const [p] = await tx.select({ id: properties.id }).from(properties).where(and(eq(properties.id, input.propertyId), isNull(properties.deletedAt)));
    if (!p) throw new ActionError('Property not found');
    let tag = input.tagNumber?.toUpperCase() || null;
    if (!tag) {
      const [n] = (await tx.execute<{ n: number }>(sql`select count(*)::int + 1 as n from property_keys`)) as unknown as { n: number }[];
      tag = `K-${String(n?.n ?? 1).padStart(3, '0')}`;
    } else {
      const [dupe] = await tx.select({ id: propertyKeys.id }).from(propertyKeys).where(eq(propertyKeys.tagNumber, tag));
      if (dupe) throw new ActionError('That tag number is already used', { tagNumber: ['Already used on another key'] });
    }
    const [row] = await tx
      .insert(propertyKeys)
      .values({
        organisationId: session.orgId, propertyId: p.id, label: input.label, tagNumber: tag, copies: input.copies,
        location: input.location || null, createdBy: session.userId, updatedBy: session.userId,
      })
      .returning({ id: propertyKeys.id, tagNumber: propertyKeys.tagNumber });
    await tx.insert(keyMovements).values({ organisationId: session.orgId, keyId: row!.id, action: 'check_in', toHolderType: 'office', purpose: 'Added to the register', createdBy: session.userId });
    setAudit({ summary: `Key ${tag} added: ${input.label}` });
    return row!;
  },
);

export const moveKey = action(
  { module: 'keys', perm: 'edit', input: moveKeyInput, audit: { action: 'update', entityType: 'property_keys' } },
  async ({ tx, session, input, setAudit }) => {
    const [k] = await tx
      .select()
      .from(propertyKeys)
      .where(and(eq(propertyKeys.id, input.keyId), isNull(propertyKeys.deletedAt)))
      .for('update');
    if (!k) throw new ActionError('Key not found');
    // Data scope (the scope SQL uses the x alias).
    const [allowed] = (await tx.execute<{ id: string }>(sql`select x.id from property_keys x where x.id = ${k.id} and ${keyScope(session, 'edit')}`)) as unknown as { id: string }[];
    if (!allowed) throw new ActionError('You cannot move this key');
    const now = new Date();
    const m = {
      action: input.action,
      toHolderType: (input.toHolderType ?? null) as HolderType | null,
      toUserId: input.toUserId ?? null,
      toContactId: input.toContactId ?? null,
      dueBackAt: input.dueBackAt ? new Date(input.dueBackAt) : null,
    };
    const err = validateMove({ status: k.status as KeyStatus, holderType: k.holderType, holderUserId: k.holderUserId, holderContactId: k.holderContactId, dueBackAt: k.dueBackAt }, m, now);
    if (err) throw new ActionError(err);
    const next = applyMove(m, now);
    await tx
      .update(propertyKeys)
      .set({ ...next, updatedBy: session.userId })
      .where(eq(propertyKeys.id, k.id));
    const [mv] = await tx
      .insert(keyMovements)
      .values({
        organisationId: session.orgId, keyId: k.id, action: input.action, toHolderType: next.holderType, toUserId: next.holderUserId,
        toContactId: next.holderContactId, visitId: input.visitId ?? null, purpose: input.purpose || null, dueBackAt: next.dueBackAt,
        occurredAt: now, createdBy: session.userId,
      })
      .returning({ id: keyMovements.id });
    setAudit({ entityId: k.id, summary: `Key ${k.tagNumber ?? k.label}: ${ACTION_LABEL[input.action].toLowerCase()}`, changes: { status: { from: k.status, to: next.status } } });
    return { id: k.id, movementId: mv!.id, status: next.status, dueBackAt: next.dueBackAt?.toISOString() ?? null };
  },
);
