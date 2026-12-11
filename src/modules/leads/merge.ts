// Contact merge: move everything that points at the merged contact onto the survivor, keep chosen field values,
// copy consents (they are immutable), soft-delete the merged contact and record a contact_merges row.
// Runs inside the caller's org-scoped transaction; every table moves inside its own savepoint so one conflict
// (a unique pair that already exists on the survivor) never aborts the whole merge.
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { activities, contactConsents, contactMerges, contacts } from '@/db/schema';
import type { MergeField } from './schema';

/** Every (table, column) that references contacts.id, except the immutable consent log and the merge log itself. */
export const CONTACT_REFS: readonly (readonly [string, string])[] = [
  ['activities', 'contact_id'],
  ['alerts', 'contact_id'],
  ['booking_applicants', 'contact_id'],
  ['broadcast_recipients', 'contact_id'],
  ['call_queue_items', 'contact_id'],
  ['calls', 'contact_id'],
  ['contact_relations', 'contact_id'],
  ['contact_relations', 'related_contact_id'],
  ['conversations', 'contact_id'],
  ['deal_participants', 'contact_id'],
  ['deals', 'owner_contact_id'],
  ['deals', 'primary_contact_id'],
  ['dpdp_requests', 'contact_id'],
  ['feedback_responses', 'contact_id'],
  ['form_submissions', 'contact_id'],
  ['invoices', 'bill_to_contact_id'],
  ['key_movements', 'to_contact_id'],
  ['kyc_documents', 'contact_id'],
  ['lead_enquiries', 'contact_id'],
  ['leads', 'contact_id'],
  ['leads', 'referred_by_contact_id'],
  ['lease_parties', 'contact_id'],
  ['maintenance_requests', 'raised_by_contact_id'],
  ['maintenance_requests', 'vendor_contact_id'],
  ['mandates', 'owner_contact_id'],
  ['messages', 'contact_id'],
  ['partner_registrations', 'contact_id'],
  ['partners', 'contact_id'],
  ['payments', 'contact_id'],
  ['portal_users', 'contact_id'],
  ['property_keys', 'holder_contact_id'],
  ['property_owners', 'contact_id'],
  ['referrals', 'referrer_contact_id'],
  ['reminders', 'contact_id'],
  ['review_requests', 'contact_id'],
  ['reviews', 'contact_id'],
  ['saved_searches', 'contact_id'],
  ['segment_members', 'contact_id'],
  ['tasks', 'contact_id'],
  ['tracked_links', 'contact_id'],
  ['utm_touches', 'contact_id'],
  ['visits', 'contact_id'],
  ['walk_ins', 'contact_id'],
] as const;

type ContactRow = typeof contacts.$inferSelect;

export interface MergePlanField {
  field: MergeField;
  survivor: unknown;
  merged: unknown;
  winner: 'survivor' | 'merged';
}

/** Which value wins for each field. Pure, so the dialog and tests share it. Empty survivor values fall back to merged. */
export function planMerge(
  survivor: Pick<ContactRow, MergeField>,
  merged: Pick<ContactRow, MergeField>,
  winners: Partial<Record<MergeField, 'survivor' | 'merged'>>,
  fields: readonly MergeField[],
): { patch: Partial<Pick<ContactRow, MergeField>>; plan: MergePlanField[] } {
  const patch: Partial<Record<MergeField, unknown>> = {};
  const plan: MergePlanField[] = [];
  for (const f of fields) {
    const s = survivor[f];
    const m = merged[f];
    const empty = s === null || s === undefined || s === '';
    const winner = winners[f] ?? (empty && m != null && m !== '' ? 'merged' : 'survivor');
    plan.push({ field: f, survivor: s, merged: m, winner });
    if (winner === 'merged' && m !== s) patch[f] = m;
  }
  return { patch: patch as Partial<Pick<ContactRow, MergeField>>, plan };
}

export interface MergeResult {
  survivorId: string;
  mergedId: string;
  moved: Record<string, number>;
  skipped: string[];
  consentsCopied: number;
}

const ident = (s: string) => sql.raw(`"${s.replace(/"/g, '')}"`);

export async function mergeContacts(
  tx: Tx,
  args: {
    orgId: string;
    actorUserId: string | null;
    survivorId: string;
    mergedId: string;
    winners: Partial<Record<MergeField, 'survivor' | 'merged'>>;
    fields: readonly MergeField[];
  },
): Promise<MergeResult> {
  const { orgId, survivorId, mergedId } = args;
  if (survivorId === mergedId) throw new Error('Choose two different contacts');
  const rows = await tx
    .select()
    .from(contacts)
    .where(and(isNull(contacts.deletedAt), sql`${contacts.id} in (${survivorId}::uuid, ${mergedId}::uuid)`))
    .for('update');
  const survivor = rows.find((r) => r.id === survivorId);
  const merged = rows.find((r) => r.id === mergedId);
  if (!survivor || !merged) throw new Error('One of the contacts no longer exists');

  const { patch, plan } = planMerge(survivor, merged, args.winners, args.fields);
  const now = new Date();

  // 1. Move references, each table in a savepoint.
  const moved: Record<string, number> = {};
  const skipped: string[] = [];
  for (const [table, col] of CONTACT_REFS) {
    try {
      const n = await tx.transaction(async (sp) => {
        const r = await sp.execute(sql`update ${ident(table)} set ${ident(col)} = ${survivorId}::uuid where ${ident(col)} = ${mergedId}::uuid`);
        return (r as unknown as { count?: number }).count ?? 0;
      });
      if (n) moved[`${table}.${col}`] = n;
    } catch {
      skipped.push(`${table}.${col}`);
    }
  }
  // Self-relations created by the move are meaningless.
  await tx.execute(sql`delete from contact_relations where contact_id = related_contact_id and contact_id = ${survivorId}::uuid`);

  // Tags: copy, skipping pairs the survivor already has.
  await tx.execute(sql`
    insert into taggings (organisation_id, tag_id, entity_type, entity_id, created_by)
    select organisation_id, tag_id, entity_type, ${survivorId}::uuid, ${args.actorUserId}::uuid
    from taggings where entity_type = 'contact' and entity_id = ${mergedId}::uuid
    on conflict do nothing`);

  // 2. Consents are immutable: insert copies for the survivor (evidence keeps the original row id).
  const consents = await tx.select().from(contactConsents).where(eq(contactConsents.contactId, mergedId));
  if (consents.length) {
    await tx.insert(contactConsents).values(
      consents.map((c) => ({
        organisationId: c.organisationId,
        contactId: survivorId,
        purpose: c.purpose,
        status: c.status,
        source: `merge:${c.source}`.slice(0, 200),
        noticeVersion: c.noticeVersion,
        evidence: { ...(c.evidence ?? {}), text: c.evidence?.text ?? `Copied from consent ${c.id} on merge` },
        capturedAt: c.capturedAt,
      })),
    );
  }

  // 3. Survivor gets the chosen values, the union of roles, phones and emails.
  const altPhones = new Set([...(survivor.altPhones ?? []), ...(merged.altPhones ?? [])]);
  const altEmails = new Set([...(survivor.altEmails ?? []), ...(merged.altEmails ?? [])]);
  const finalPhone = (patch.primaryPhone ?? survivor.primaryPhone) as string | null;
  const finalEmail = (patch.primaryEmail ?? survivor.primaryEmail) as string | null;
  for (const p of [survivor.primaryPhone, merged.primaryPhone]) if (p && p !== finalPhone) altPhones.add(p);
  for (const e of [survivor.primaryEmail, merged.primaryEmail]) if (e && e !== finalEmail) altEmails.add(e);
  if (finalPhone) altPhones.delete(finalPhone);
  if (finalEmail) altEmails.delete(finalEmail);
  const roles = Array.from(new Set([...(survivor.roles ?? []), ...(merged.roles ?? [])])) as ContactRow['roles'];
  const phoneNormalized = finalPhone ? finalPhone.replace(/\D/g, '').slice(-10) : survivor.phoneNormalized;

  // Soft-delete the merged contact first so a unique phone or email index never sees both.
  await tx.update(contacts).set({ deletedAt: now, updatedAt: now, updatedBy: args.actorUserId }).where(eq(contacts.id, mergedId));
  await tx
    .update(contacts)
    .set({
      ...patch,
      phoneNormalized,
      roles,
      altPhones: [...altPhones],
      altEmails: [...altEmails],
      isNri: survivor.isNri || merged.isNri,
      doNotContact: survivor.doNotContact || merged.doNotContact,
      dnd: survivor.dnd || merged.dnd,
      customFields: { ...(merged.customFields ?? {}), ...(survivor.customFields ?? {}) },
      updatedAt: now,
      updatedBy: args.actorUserId,
    })
    .where(eq(contacts.id, survivorId));

  // 4. Merge log and a timeline entry.
  await tx.insert(contactMerges).values({
    organisationId: orgId,
    primaryContactId: survivorId,
    mergedContactId: mergedId,
    createdBy: args.actorUserId,
    snapshot: { merged, survivorBefore: survivor, plan, moved, skipped } as unknown as Record<string, unknown>,
  });
  const consentsCopied = consents.length;
  await tx.insert(activities).values({
    organisationId: orgId,
    type: 'merge',
    subjectType: 'contact',
    subjectId: survivorId,
    contactId: survivorId,
    actorUserId: args.actorUserId,
    title: `Merged ${merged.fullName} into this contact`,
    meta: { mergedContactId: mergedId, moved, skipped, consentsCopied },
  });

  return { survivorId, mergedId, moved, skipped, consentsCopied };
}
