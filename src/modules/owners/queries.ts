import 'server-only';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { buildings, contacts, listings, mandates, microMarkets, properties, propertyOwners, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { applyFieldMask, scopeWhere } from '@/lib/rbac';

export interface OwnerRow {
  id: string;
  fullName: string;
  primaryPhone: string | null;
  primaryEmail: string | null;
  roles: string[];
  language: string | null;
  isNri: boolean;
  city: string | null;
  notes: string | null;
  ownerUserId: string | null;
  ownerUserName: string | null;
  propertiesCount: number;
  liveListings: number;
  activeMandates: number;
  nextMandateEnd: string | null;
  portalAccess: boolean;
  createdAt: Date;
}

const ownerRoleFilter = sql`${contacts.roles} && array['owner','landlord']::contact_role[]`;

export async function listOwners(session: Session): Promise<OwnerRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({
        id: contacts.id, fullName: contacts.fullName, primaryPhone: contacts.primaryPhone, primaryEmail: contacts.primaryEmail, roles: contacts.roles,
        language: contacts.language, isNri: contacts.isNri, city: contacts.city, notes: contacts.notes, ownerUserId: contacts.ownerUserId,
        ownerUserName: users.fullName, createdAt: contacts.createdAt,
        propertiesCount: sql<number>`(select count(*)::int from property_owners po where po.contact_id = ${contacts.id} and po.deleted_at is null)`,
        liveListings: sql<number>`(select count(*)::int from listings l join property_owners po on po.property_id = l.property_id and po.deleted_at is null where po.contact_id = ${contacts.id} and l.deleted_at is null and l.status in ('available','on_hold','under_offer'))`,
        activeMandates: sql<number>`(select count(*)::int from mandates m where m.owner_contact_id = ${contacts.id} and m.deleted_at is null and m.status = 'active')`,
        nextMandateEnd: sql<string | null>`(select min(m.end_date)::text from mandates m where m.owner_contact_id = ${contacts.id} and m.deleted_at is null and m.status = 'active')`,
        portalAccess: sql<boolean>`exists (select 1 from portal_users pu where pu.contact_id = ${contacts.id} and pu.kind = 'owner' and pu.is_active and pu.deleted_at is null)`,
      })
      .from(contacts)
      .leftJoin(users, eq(users.id, contacts.ownerUserId))
      .where(and(isNull(contacts.deletedAt), ownerRoleFilter, scopeWhere(session, 'owners', 'view', contacts.ownerUserId)))
      .orderBy(asc(contacts.fullName));
    return rows.map((r) => applyFieldMask(session, 'contacts', r));
  });
}

export interface OwnerProperty {
  propertyId: string;
  relation: string;
  isPrimary: boolean;
  buildingId: string | null;
  buildingName: string | null;
  marketName: string;
  propertyType: string;
  segment: string;
  wing: string | null;
  unitNumber: string | null;
  floorNumber: number | null;
  bhk: number | null;
  carpetSqft: number | null;
}
export interface OwnerListing { id: string; propertyId: string; code: string; title: string; listingType: string; status: string; pricePaise: number | null; rentPaiseMonthly: number | null; isPublished: boolean }
export interface OwnerMandate {
  id: string;
  propertyId: string;
  propertyLabel: string;
  kind: 'exclusive' | 'non_exclusive' | 'open';
  status: 'draft' | 'active' | 'expired' | 'terminated';
  startDate: string | null;
  endDate: string | null;
  commissionPercent: number | null;
  commissionMonths: number | null;
  commissionTerms: string | null;
}
export interface OwnerDetail { properties: OwnerProperty[]; listings: OwnerListing[]; mandates: OwnerMandate[] }

export function propertyLabel(p: { buildingName: string | null; wing: string | null; floorNumber: number | null; bhk: number | null; propertyType: string; marketName: string }): string {
  const where = p.buildingName ?? p.marketName;
  const kind = p.bhk ? `${p.bhk} BHK` : p.propertyType.replace(/_/g, ' ');
  return [kind, where, p.wing ? `Wing ${p.wing}` : null, p.floorNumber !== null ? `Floor ${p.floorNumber}` : null].filter(Boolean).join(', ');
}

export async function ownerDetail(session: Session, contactId: string): Promise<OwnerDetail | null> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [visible] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, contactId), isNull(contacts.deletedAt), scopeWhere(session, 'owners', 'view', contacts.ownerUserId)));
    if (!visible) return null;
    const props = await tx
      .select({
        propertyId: properties.id, relation: propertyOwners.relation, isPrimary: propertyOwners.isPrimary, buildingId: properties.buildingId,
        buildingName: buildings.name, marketName: microMarkets.name, propertyType: properties.propertyType, segment: properties.segment,
        wing: properties.wing, unitNumber: properties.unitNumber, floorNumber: properties.floorNumber, bhk: properties.bhk, carpetSqft: properties.carpetSqft,
      })
      .from(propertyOwners)
      .innerJoin(properties, eq(properties.id, propertyOwners.propertyId))
      .innerJoin(microMarkets, eq(microMarkets.id, properties.microMarketId))
      .leftJoin(buildings, eq(buildings.id, properties.buildingId))
      .where(and(eq(propertyOwners.contactId, contactId), isNull(propertyOwners.deletedAt), isNull(properties.deletedAt)))
      .orderBy(asc(buildings.name));
    const ids = props.map((p) => p.propertyId);
    const [ls, ms] = ids.length
      ? await Promise.all([
          tx.select({ id: listings.id, propertyId: listings.propertyId, code: listings.code, title: listings.title, listingType: listings.listingType, status: listings.status, pricePaise: listings.pricePaise, rentPaiseMonthly: listings.rentPaiseMonthly, isPublished: listings.isPublished })
            .from(listings).where(and(inArray(listings.propertyId, ids), isNull(listings.deletedAt))).orderBy(desc(listings.updatedAt)),
          tx.select({ id: mandates.id, propertyId: mandates.propertyId, kind: mandates.kind, status: mandates.status, startDate: mandates.startDate, endDate: mandates.endDate, commissionPercent: mandates.commissionPercent, commissionMonths: mandates.commissionMonths, commissionTerms: mandates.commissionTerms })
            .from(mandates).where(and(eq(mandates.ownerContactId, contactId), isNull(mandates.deletedAt))).orderBy(desc(mandates.startDate)),
        ])
      : [[], []];
    const label = new Map(props.map((p) => [p.propertyId, propertyLabel(p)]));
    return {
      properties: props,
      listings: ls,
      mandates: ms.map((m) => ({ ...m, propertyLabel: label.get(m.propertyId) ?? 'Property' })),
    };
  });
}

/** Properties an owner can be linked to (for the "add existing property" picker). Small orgs: all; capped at 500. */
export async function propertyPickList(session: Session): Promise<{ id: string; label: string }[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({ id: properties.id, buildingName: buildings.name, marketName: microMarkets.name, wing: properties.wing, floorNumber: properties.floorNumber, bhk: properties.bhk, propertyType: properties.propertyType })
      .from(properties)
      .innerJoin(microMarkets, eq(microMarkets.id, properties.microMarketId))
      .leftJoin(buildings, eq(buildings.id, properties.buildingId))
      .where(isNull(properties.deletedAt))
      .orderBy(asc(buildings.name), asc(properties.floorNumber))
      .limit(500);
    return rows.map((r) => ({ id: r.id, label: propertyLabel(r) }));
  });
}
