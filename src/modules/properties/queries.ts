import 'server-only';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { buildings, contacts, listings, mandates, microMarkets, properties, propertyOwners } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { can, scopeWhere } from '@/lib/rbac';

export interface PropertyRow {
  id: string;
  buildingId: string | null;
  buildingName: string | null;
  microMarketId: string;
  marketName: string;
  propertyType: string;
  segment: 'residential' | 'commercial';
  wing: string | null;
  unitNumber: string | null;
  floorNumber: number | null;
  totalFloors: number | null;
  bhk: number | null;
  bathrooms: number | null;
  carpetSqft: number | null;
  builtUpSqft: number | null;
  facing: string | null;
  furnishing: string | null;
  coveredParking: number;
  openParking: number;
  ageYears: number | null;
  ocStatus: string;
  maintenancePaiseMonthly: number | null;
  keysLocation: string | null;
  primaryOwner: string | null;
  listingsCount: number;
  latestListingStatus: string | null;
  latestListingCode: string | null;
}

export async function listProperties(session: Session): Promise<PropertyRow[]> {
  const showOwners = can(session, 'owners', 'view');
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({
        id: properties.id, buildingId: properties.buildingId, buildingName: buildings.name, microMarketId: properties.microMarketId, marketName: microMarkets.name,
        propertyType: properties.propertyType, segment: properties.segment, wing: properties.wing, unitNumber: properties.unitNumber,
        floorNumber: properties.floorNumber, totalFloors: properties.totalFloors, bhk: properties.bhk, bathrooms: properties.bathrooms,
        carpetSqft: properties.carpetSqft, builtUpSqft: properties.builtUpSqft, facing: properties.facing, furnishing: properties.furnishing,
        coveredParking: properties.coveredParking, openParking: properties.openParking, ageYears: properties.ageYears, ocStatus: properties.ocStatus,
        maintenancePaiseMonthly: properties.maintenancePaiseMonthly, keysLocation: properties.keysLocation,
        primaryOwner: sql<string | null>`(select c.full_name from property_owners po join contacts c on c.id = po.contact_id where po.property_id = ${properties.id} and po.deleted_at is null and c.deleted_at is null order by po.is_primary desc limit 1)`,
        listingsCount: sql<number>`(select count(*)::int from listings l where l.property_id = ${properties.id} and l.deleted_at is null)`,
        latestListingStatus: sql<string | null>`(select l.status::text from listings l where l.property_id = ${properties.id} and l.deleted_at is null order by l.created_at desc limit 1)`,
        latestListingCode: sql<string | null>`(select l.code from listings l where l.property_id = ${properties.id} and l.deleted_at is null order by l.created_at desc limit 1)`,
      })
      .from(properties)
      .innerJoin(microMarkets, eq(microMarkets.id, properties.microMarketId))
      .leftJoin(buildings, eq(buildings.id, properties.buildingId))
      .where(isNull(properties.deletedAt))
      .orderBy(asc(buildings.name), asc(properties.floorNumber));
    return rows.map((r) => ({ ...r, primaryOwner: showOwners ? r.primaryOwner : null }));
  });
}

export interface PropertyDetail {
  owners: { contactId: string; fullName: string; relation: string; isPrimary: boolean }[] | null;
  listings: { id: string; code: string; title: string; listingType: string; status: string; pricePaise: number | null; rentPaiseMonthly: number | null; createdAt: Date }[];
  mandates: { id: string; kind: string; status: string; startDate: string | null; endDate: string | null; ownerName: string }[] | null;
}

export async function propertyDetail(session: Session, id: string): Promise<PropertyDetail> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const ls = await tx
      .select({ id: listings.id, code: listings.code, title: listings.title, listingType: listings.listingType, status: listings.status, pricePaise: listings.pricePaise, rentPaiseMonthly: listings.rentPaiseMonthly, createdAt: listings.createdAt })
      .from(listings)
      .where(and(eq(listings.propertyId, id), isNull(listings.deletedAt)))
      .orderBy(desc(listings.createdAt));
    if (!can(session, 'owners', 'view')) return { owners: null, listings: ls, mandates: null };
    const scope = scopeWhere(session, 'owners', 'view', contacts.ownerUserId);
    const [os, ms] = await Promise.all([
      tx.select({ contactId: contacts.id, fullName: contacts.fullName, relation: propertyOwners.relation, isPrimary: propertyOwners.isPrimary })
        .from(propertyOwners).innerJoin(contacts, eq(contacts.id, propertyOwners.contactId))
        .where(and(eq(propertyOwners.propertyId, id), isNull(propertyOwners.deletedAt), isNull(contacts.deletedAt), scope))
        .orderBy(desc(propertyOwners.isPrimary)),
      tx.select({ id: mandates.id, kind: mandates.kind, status: mandates.status, startDate: mandates.startDate, endDate: mandates.endDate, ownerName: contacts.fullName })
        .from(mandates).innerJoin(contacts, eq(contacts.id, mandates.ownerContactId))
        .where(and(eq(mandates.propertyId, id), isNull(mandates.deletedAt), scope))
        .orderBy(desc(mandates.startDate)),
    ]);
    return { owners: os, listings: ls, mandates: ms };
  });
}
