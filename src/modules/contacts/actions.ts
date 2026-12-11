'use server';
// Contact reads for the panel and merge dialog, plus tag and role edits.
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { contacts, taggings, tags } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can, scopeWhere } from '@/lib/rbac';
import { contactDetailTx, contactsForMergeTx, type ContactDetail, type MergeContact } from './queries';
import { contactRolesInput, contactTagInput, contactUntagInput } from './schema';

export async function fetchContactDetail(id: string): Promise<ContactDetail | null> {
  const session = await requireSession();
  if (!can(session, 'contacts', 'view') && !can(session, 'leads', 'view')) return null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => contactDetailTx(tx, session, id));
}

export async function fetchContactsForMerge(ids: string[]): Promise<MergeContact[]> {
  const session = await requireSession();
  if (!can(session, 'contacts', 'edit')) return [];
  const clean = ids.filter((i) => /^[0-9a-f-]{36}$/i.test(i)).slice(0, 2);
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => contactsForMergeTx(tx, session, clean));
}

async function editable(tx: Parameters<Parameters<typeof withOrg>[1]>[0], session: Awaited<ReturnType<typeof requireSession>>, ids: string[]) {
  const scope = scopeWhere(session, 'contacts', 'edit', contacts.ownerUserId);
  const own = scope ?? sql`true`;
  // Agents own contacts through their leads too.
  const viaLead = sql`exists (select 1 from leads l where l.contact_id = ${contacts.id} and l.deleted_at is null and (l.owner_user_id = ${session.userId} or l.presales_user_id = ${session.userId}))`;
  return tx
    .select({ id: contacts.id, roles: contacts.roles })
    .from(contacts)
    .where(and(inArray(contacts.id, ids), isNull(contacts.deletedAt), sql`(${own} or ${viaLead})`));
}

export const tagContacts = action(
  { module: 'contacts', perm: 'edit', input: contactTagInput, audit: { action: 'update', entityType: 'contacts' } },
  async ({ tx, session, input, setAudit }) => {
    const rows = await editable(tx, session, input.contactIds);
    if (!rows.length) throw new ActionError('You cannot edit these contacts');
    const name = input.tag.trim();
    const [existing] = await tx.select({ id: tags.id, name: tags.name }).from(tags).where(and(sql`lower(${tags.name}) = ${name.toLowerCase()}`, isNull(tags.deletedAt))).limit(1);
    const tag = existing ?? (await tx.insert(tags).values({ organisationId: session.orgId, name, createdBy: session.userId }).returning({ id: tags.id, name: tags.name }))[0]!;
    await tx
      .insert(taggings)
      .values(rows.map((r) => ({ organisationId: session.orgId, tagId: tag.id, entityType: 'contact' as const, entityId: r.id, createdBy: session.userId })))
      .onConflictDoNothing();
    setAudit({ entityId: rows.length === 1 ? rows[0]!.id : null, summary: `Tagged ${rows.length} contacts "${tag.name}"` });
    return { tag, tagged: rows.length };
  },
);

export const untagContact = action(
  { module: 'contacts', perm: 'edit', input: contactUntagInput, audit: { action: 'update', entityType: 'contacts' } },
  async ({ tx, session, input, setAudit }) => {
    const rows = await editable(tx, session, [input.contactId]);
    if (!rows.length) throw new ActionError('You cannot edit this contact');
    await tx.delete(taggings).where(and(eq(taggings.tagId, input.tagId), eq(taggings.entityType, 'contact'), eq(taggings.entityId, input.contactId)));
    setAudit({ entityId: input.contactId, summary: 'Removed a tag' });
    return { ok: true as const };
  },
);

export const setContactRoles = action(
  { module: 'contacts', perm: 'edit', input: contactRolesInput, audit: { action: 'update', entityType: 'contacts' } },
  async ({ tx, session, input, setAudit }) => {
    const [row] = await editable(tx, session, [input.contactId]);
    if (!row) throw new ActionError('You cannot edit this contact');
    const roles = Array.from(new Set(input.roles)) as (typeof contacts.$inferInsert)['roles'];
    await tx.update(contacts).set({ roles, updatedBy: session.userId }).where(eq(contacts.id, input.contactId));
    setAudit({ entityId: input.contactId, summary: 'Changed roles', changes: { roles: { from: row.roles, to: roles } } });
    return { roles: roles as string[] };
  },
);
