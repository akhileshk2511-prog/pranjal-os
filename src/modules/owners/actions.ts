'use server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '@/db/client';
import { contacts, mandates, properties, propertyOwners } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { ownerDetail, propertyPickList, type OwnerDetail } from './queries';
import { idInput, linkPropertyInput, mandateInput, mandateUpdate, ownerInput, ownerUpdate } from './schema';

const tenDigits = (e164: string) => e164.replace(/\D/g, '').slice(-10);

function splitName(full: string): { firstName: string; lastName: string | null } {
  const parts = full.trim().split(/\s+/);
  return { firstName: parts[0]!, lastName: parts.length > 1 ? parts.slice(1).join(' ') : null };
}

export const createOwner = action(
  { module: 'owners', perm: 'create', input: ownerInput, audit: { action: 'create', entityType: 'contacts' }, tags: ['owners'] },
  async ({ tx, session, input, setAudit }) => {
    const phone10 = tenDigits(input.primaryPhone);
    // Dedupe on phone: an existing contact gains the owner/landlord role instead of creating a duplicate.
    const [existing] = await tx
      .select({ id: contacts.id, fullName: contacts.fullName, roles: contacts.roles })
      .from(contacts)
      .where(and(eq(contacts.phoneNormalized, phone10), isNull(contacts.deletedAt)))
      .limit(1);
    if (existing) {
      const roles = Array.from(new Set([...existing.roles, ...input.roles]));
      await tx.update(contacts).set({ roles, updatedBy: session.userId }).where(eq(contacts.id, existing.id));
      setAudit({ entityId: existing.id, summary: `Marked ${existing.fullName} as ${input.roles.join(' and ')}`, meta: { deduped: true } });
      return { id: existing.id, existing: true, fullName: existing.fullName };
    }
    const [row] = await tx
      .insert(contacts)
      .values({
        organisationId: session.orgId,
        ...splitName(input.fullName),
        fullName: input.fullName,
        primaryPhone: input.primaryPhone,
        phoneNormalized: phone10,
        primaryEmail: input.primaryEmail,
        roles: input.roles,
        language: input.language ?? null,
        isNri: input.isNri,
        city: input.city,
        notes: input.notes,
        ownerUserId: input.ownerUserId ?? session.userId,
        createdBy: session.userId,
        updatedBy: session.userId,
      })
      .returning({ id: contacts.id, fullName: contacts.fullName });
    setAudit({ summary: `Added owner ${input.fullName}` });
    return { id: row!.id, existing: false, fullName: row!.fullName };
  },
);


export const updateOwner = action(
  { module: 'owners', perm: 'edit', input: ownerUpdate, audit: { action: 'update', entityType: 'contacts' }, tags: (i) => ['owners', `contact:${i.id}`] },
  async ({ tx, session, input, scope, setAudit }) => {
    const [before] = await tx.select().from(contacts).where(and(eq(contacts.id, input.id), isNull(contacts.deletedAt)));
    if (!before) throw new ActionError('This owner no longer exists');
    if (scope === 'own' && before.ownerUserId !== session.userId) throw new ActionError('You can only edit owners assigned to you');
    const phone10 = tenDigits(input.primaryPhone);
    const [dupe] = await tx
      .select({ id: contacts.id, fullName: contacts.fullName })
      .from(contacts)
      .where(and(eq(contacts.phoneNormalized, phone10), isNull(contacts.deletedAt), sql`${contacts.id} <> ${input.id}`))
      .limit(1);
    if (dupe) throw new ActionError(`This number belongs to ${dupe.fullName}`, { primaryPhone: [`Already on file for ${dupe.fullName}`] });
    const keepRoles = before.roles.filter((r) => r !== 'owner' && r !== 'landlord');
    const next = {
      ...splitName(input.fullName),
      fullName: input.fullName,
      primaryPhone: input.primaryPhone,
      phoneNormalized: phone10,
      primaryEmail: input.primaryEmail,
      roles: Array.from(new Set([...keepRoles, ...input.roles])),
      language: input.language ?? null,
      isNri: input.isNri,
      city: input.city,
      notes: input.notes,
      ownerUserId: input.ownerUserId ?? before.ownerUserId,
    };
    await tx.update(contacts).set({ ...next, updatedBy: session.userId }).where(eq(contacts.id, input.id));
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [k, v] of Object.entries(next)) {
      const old = (before as Record<string, unknown>)[k];
      if (JSON.stringify(old ?? null) !== JSON.stringify(v ?? null)) changes[k] = { from: old ?? null, to: v ?? null };
    }
    setAudit({ entityId: input.id, summary: `Edited owner ${input.fullName}`, changes });
    return { id: input.id };
  },
);

export const archiveOwner = action(
  { module: 'owners', perm: 'delete', input: idInput, audit: { action: 'delete', entityType: 'contacts' }, tags: ['owners'] },
  async ({ tx, session, input, setAudit }) => {
    const [live] = await tx.execute<{ n: number }>(
      sql`select count(*)::int as n from mandates where owner_contact_id = ${input.id} and deleted_at is null and status = 'active'`,
    );
    if ((live?.n ?? 0) > 0) throw new ActionError('This owner has an active mandate. End or terminate it first.');
    const [row] = await tx.update(contacts).set({ deletedAt: new Date(), updatedBy: session.userId }).where(eq(contacts.id, input.id)).returning({ fullName: contacts.fullName });
    setAudit({ entityId: input.id, summary: `Archived owner ${row?.fullName ?? ''}` });
    return { id: input.id };
  },
);

export const restoreOwner = action(
  { module: 'owners', perm: 'delete', input: idInput, audit: { action: 'restore', entityType: 'contacts' }, tags: ['owners'] },
  async ({ tx, session, input }) => {
    await tx.update(contacts).set({ deletedAt: null, updatedBy: session.userId }).where(eq(contacts.id, input.id));
    return { id: input.id };
  },
);

async function ownsProperty(tx: Tx, ownerContactId: string, propertyId: string): Promise<boolean> {
  const [link] = await tx
    .select({ id: propertyOwners.id })
    .from(propertyOwners)
    .where(and(eq(propertyOwners.contactId, ownerContactId), eq(propertyOwners.propertyId, propertyId), isNull(propertyOwners.deletedAt)))
    .limit(1);
  return !!link;
}

export const createMandate = action(
  { module: 'owners', perm: 'edit', input: mandateInput, audit: { action: 'create', entityType: 'mandates' }, tags: (i) => ['owners', `contact:${i.ownerContactId}`] },
  async ({ tx, session, input, setAudit }) => {
    if (!(await ownsProperty(tx, input.ownerContactId, input.propertyId))) {
      throw new ActionError('Link this property to the owner first', { propertyId: ['This owner is not linked to that property'] });
    }
    const [row] = await tx
      .insert(mandates)
      .values({ organisationId: session.orgId, ...input, signedAt: input.status === 'active' ? new Date() : null, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: mandates.id });
    setAudit({ summary: `Added ${input.kind.replace('_', '-')} mandate ${input.startDate} to ${input.endDate}` });
    return { id: row!.id };
  },
);

export const updateMandate = action(
  { module: 'owners', perm: 'edit', input: mandateUpdate, audit: { action: 'update', entityType: 'mandates' }, tags: (i) => ['owners', `contact:${i.ownerContactId}`] },
  async ({ tx, session, input, setAudit }) => {
    const { id, ...rest } = input;
    const [before] = await tx.select().from(mandates).where(and(eq(mandates.id, id), isNull(mandates.deletedAt)));
    if (!before) throw new ActionError('This mandate no longer exists');
    await tx.update(mandates).set({ ...rest, updatedBy: session.userId }).where(eq(mandates.id, id));
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [k, v] of Object.entries(rest)) {
      const old = (before as Record<string, unknown>)[k];
      if (String(old ?? '') !== String(v ?? '')) changes[k] = { from: old ?? null, to: v ?? null };
    }
    setAudit({ entityId: id, summary: 'Edited mandate', changes });
    return { id };
  },
);

export const linkProperty = action(
  { module: 'owners', perm: 'edit', input: linkPropertyInput, audit: { action: 'update', entityType: 'property_owners' }, tags: (i) => ['owners', `contact:${i.ownerContactId}`] },
  async ({ tx, session, input, setAudit }) => {
    let propertyId = input.propertyId ?? null;
    if (!propertyId && input.property) {
      if (!can(session, 'properties', 'create')) throw new ActionError('You cannot add new properties. Pick an existing one.');
      const [p] = await tx
        .insert(properties)
        .values({ organisationId: session.orgId, ...input.property, createdBy: session.userId, updatedBy: session.userId })
        .returning({ id: properties.id });
      propertyId = p!.id;
    }
    if (!propertyId) throw new ActionError('Pick an existing property or describe a new one');
    if (await ownsProperty(tx, input.ownerContactId, propertyId)) throw new ActionError('This owner is already linked to that property');
    const [hasPrimary] = await tx
      .select({ id: propertyOwners.id })
      .from(propertyOwners)
      .where(and(eq(propertyOwners.propertyId, propertyId), eq(propertyOwners.isPrimary, true), isNull(propertyOwners.deletedAt)))
      .limit(1);
    const [row] = await tx
      .insert(propertyOwners)
      .values({ organisationId: session.orgId, propertyId, contactId: input.ownerContactId, relation: input.relation, isPrimary: !hasPrimary, createdBy: session.userId })
      .returning({ id: propertyOwners.id });
    setAudit({ entityId: row!.id, summary: input.property ? 'Added a new property to owner' : 'Linked property to owner', meta: { propertyId } });
    return { id: row!.id, propertyId };
  },
);

export const unlinkProperty = action(
  { module: 'owners', perm: 'edit', input: z.object({ ownerContactId: z.uuid(), propertyId: z.uuid() }), audit: { action: 'delete', entityType: 'property_owners' }, tags: (i) => ['owners', `contact:${i.ownerContactId}`] },
  async ({ tx, session, input }) => {
    await tx
      .update(propertyOwners)
      .set({ deletedAt: new Date(), updatedBy: session.userId })
      .where(and(eq(propertyOwners.contactId, input.ownerContactId), eq(propertyOwners.propertyId, input.propertyId), isNull(propertyOwners.deletedAt)));
    return { id: input.propertyId };
  },
);

/** Lazy panel data. */
export async function fetchOwnerDetail(id: string): Promise<OwnerDetail | null> {
  const parsed = idInput.safeParse({ id });
  if (!parsed.success) return null;
  const session = await requireSession();
  if (!can(session, 'owners', 'view')) return null;
  return ownerDetail(session, parsed.data.id);
}

export async function fetchPropertyPickList(): Promise<{ id: string; label: string }[]> {
  const session = await requireSession();
  if (!can(session, 'properties', 'view') && !can(session, 'owners', 'edit')) return [];
  return propertyPickList(session);
}
