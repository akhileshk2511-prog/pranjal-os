// Contact reads. A contact is visible when the session's contacts scope covers its owner, or when one of its leads is visible.
import 'server-only';
import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { contactConsents, contacts, leads, listings, propertyOwners, stages, taggings, tags, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { fieldAccess, maskEmail, maskPhone, scopeWhere } from '@/lib/rbac';
import { leadVisibleWhere } from '@/modules/leads/detail/access';

export interface ContactRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  roles: string[];
  tags: { id: string; name: string }[];
  city: string | null;
  ownerName: string | null;
  leadsCount: number;
  openLeads: number;
  listingsCount: number;
  isNri: boolean;
  doNotContact: boolean;
  createdAt: string;
  lastContactedAt: string | null;
}

export interface ContactDetail extends ContactRow {
  altPhones: string[];
  altEmails: string[];
  language: string | null;
  notes: string | null;
  leads: { id: string; code: string; status: string; stageName: string; ownerName: string | null; intent: string; createdAt: string; canOpen: boolean }[];
  listings: { id: string; code: string; title: string; status: string; listingType: string; relation: string }[];
  consents: { purpose: string; status: string; source: string; capturedAt: string }[];
  merges: number;
}

export function contactVisibleWhere(session: Session): SQL {
  const own = scopeWhere(session, 'contacts', 'view', contacts.ownerUserId);
  const viaLead = sql`exists (select 1 from leads where leads.contact_id = ${contacts.id} and ${leadVisibleWhere(session, 'view')})`;
  return and(isNull(contacts.deletedAt), own ? or(own, viaLead) : undefined)!;
}

function maskFor(session: Session) {
  const p = fieldAccess(session, 'contacts', 'primaryPhone');
  const e = fieldAccess(session, 'contacts', 'primaryEmail');
  return {
    phone: (v: string | null) => (p === 'hidden' ? null : p === 'masked' ? maskPhone(v) : v),
    email: (v: string | null) => (e === 'hidden' ? null : e === 'masked' ? maskEmail(v) : v),
  };
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export async function listContactsTx(tx: Tx, session: Session, limit = 5000): Promise<ContactRow[]> {
  const m = maskFor(session);
  const rows = await tx
    .select({
      id: contacts.id,
      name: contacts.fullName,
      phone: contacts.primaryPhone,
      email: contacts.primaryEmail,
      roles: contacts.roles,
      city: contacts.city,
      ownerName: users.fullName,
      isNri: contacts.isNri,
      doNotContact: contacts.doNotContact,
      createdAt: contacts.createdAt,
      lastContactedAt: contacts.lastContactedAt,
      leadsCount: sql<number>`(select count(*)::int from leads l where l.contact_id = ${contacts.id} and l.deleted_at is null)`,
      openLeads: sql<number>`(select count(*)::int from leads l where l.contact_id = ${contacts.id} and l.deleted_at is null and l.status in ('new','open'))`,
      listingsCount: sql<number>`(select count(*)::int from property_owners po join listings li on li.property_id = po.property_id and li.deleted_at is null where po.contact_id = ${contacts.id} and po.deleted_at is null)`,
      tags: sql<{ id: string; name: string }[]>`coalesce((select json_agg(json_build_object('id', t.id, 'name', t.name) order by t.name) from taggings tg join tags t on t.id = tg.tag_id and t.deleted_at is null where tg.entity_type = 'contact' and tg.entity_id = ${contacts.id}), '[]'::json)`,
    })
    .from(contacts)
    .leftJoin(users, eq(users.id, contacts.ownerUserId))
    .where(contactVisibleWhere(session))
    .orderBy(desc(contacts.createdAt), desc(contacts.id))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    phone: m.phone(r.phone),
    email: m.email(r.email),
    roles: (r.roles ?? []) as string[],
    createdAt: r.createdAt.toISOString(),
    lastContactedAt: iso(r.lastContactedAt),
  }));
}

export async function contactDetailTx(tx: Tx, session: Session, id: string): Promise<ContactDetail | null> {
  const m = maskFor(session);
  const [c] = await tx
    .select({ c: contacts, ownerName: users.fullName })
    .from(contacts)
    .leftJoin(users, eq(users.id, contacts.ownerUserId))
    .where(and(eq(contacts.id, id), contactVisibleWhere(session)))
    .limit(1);
  if (!c) return null;
  const visible = leadVisibleWhere(session, 'view');
  const [ls, li, cs, tg, mg] = await Promise.all([
    tx
      .select({
        id: leads.id, code: leads.code, status: leads.status, stageName: stages.name, ownerName: users.fullName, intent: leads.intent,
        createdAt: leads.createdAt, canOpen: sql<boolean>`${visible}`,
      })
      .from(leads)
      .innerJoin(stages, eq(stages.id, leads.stageId))
      .leftJoin(users, eq(users.id, leads.ownerUserId))
      .where(and(eq(leads.contactId, id), isNull(leads.deletedAt)))
      .orderBy(desc(leads.createdAt)),
    tx
      .select({ id: listings.id, code: listings.code, title: listings.title, status: listings.status, listingType: listings.listingType, relation: propertyOwners.relation })
      .from(propertyOwners)
      .innerJoin(listings, and(eq(listings.propertyId, propertyOwners.propertyId), isNull(listings.deletedAt)))
      .where(and(eq(propertyOwners.contactId, id), isNull(propertyOwners.deletedAt)))
      .orderBy(desc(listings.createdAt))
      .limit(50),
    tx
      .select({ purpose: contactConsents.purpose, status: contactConsents.status, source: contactConsents.source, capturedAt: contactConsents.capturedAt })
      .from(contactConsents)
      .where(eq(contactConsents.contactId, id))
      .orderBy(desc(contactConsents.capturedAt))
      .limit(30),
    tx
      .select({ id: tags.id, name: tags.name })
      .from(taggings)
      .innerJoin(tags, and(eq(tags.id, taggings.tagId), isNull(tags.deletedAt)))
      .where(and(eq(taggings.entityType, 'contact'), eq(taggings.entityId, id)))
      .orderBy(asc(tags.name)),
    tx.execute(sql`select count(*)::int as n from contact_merges where primary_contact_id = ${id}::uuid`),
  ]);
  const row = c.c;
  return {
    id: row.id,
    name: row.fullName,
    phone: m.phone(row.primaryPhone),
    email: m.email(row.primaryEmail),
    roles: (row.roles ?? []) as string[],
    tags: tg,
    city: row.city,
    ownerName: c.ownerName,
    leadsCount: ls.length,
    openLeads: ls.filter((l) => l.status === 'new' || l.status === 'open').length,
    listingsCount: li.length,
    isNri: row.isNri,
    doNotContact: row.doNotContact,
    createdAt: row.createdAt.toISOString(),
    lastContactedAt: iso(row.lastContactedAt),
    altPhones: (row.altPhones ?? []).map((p) => m.phone(p) ?? '').filter(Boolean),
    altEmails: (row.altEmails ?? []).map((e) => m.email(e) ?? '').filter(Boolean),
    language: row.language,
    notes: row.notes,
    leads: ls.map((l) => ({ ...l, createdAt: l.createdAt.toISOString(), canOpen: !!l.canOpen })),
    listings: li,
    consents: cs.map((x) => ({ ...x, capturedAt: x.capturedAt.toISOString() })),
    merges: Number((mg as unknown as { n: number }[])[0]?.n ?? 0),
  };
}

/** Full rows for the merge dialog (unmasked only when the session may see phones). */
export async function contactsForMergeTx(tx: Tx, session: Session, ids: string[]) {
  const m = maskFor(session);
  const rows = await tx
    .select({
      id: contacts.id, fullName: contacts.fullName, primaryPhone: contacts.primaryPhone, primaryEmail: contacts.primaryEmail, language: contacts.language,
      city: contacts.city, ownerUserId: contacts.ownerUserId, notes: contacts.notes, roles: contacts.roles, createdAt: contacts.createdAt,
      leadsCount: sql<number>`(select count(*)::int from leads l where l.contact_id = ${contacts.id} and l.deleted_at is null)`,
    })
    .from(contacts)
    .where(and(inArray(contacts.id, ids), contactVisibleWhere(session)));
  return rows.map((r) => ({ ...r, primaryPhone: m.phone(r.primaryPhone), primaryEmail: m.email(r.primaryEmail), createdAt: r.createdAt.toISOString(), roles: (r.roles ?? []) as string[] }));
}
export type MergeContact = Awaited<ReturnType<typeof contactsForMergeTx>>[number];
