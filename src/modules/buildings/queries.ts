import 'server-only';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { buildings, contacts, developers, listingDocuments, listings, media, microMarkets, properties, propertyOwners } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { can, scopeWhere } from '@/lib/rbac';

export interface BuildingRow {
  id: string;
  name: string;
  slug: string;
  microMarketId: string;
  marketName: string;
  developerId: string | null;
  developerName: string | null;
  address: string | null;
  landmark: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  yearBuilt: number | null;
  totalFloors: number | null;
  wings: string[];
  unitsCount: number | null;
  ocStatus: 'received' | 'partial' | 'pending' | 'not_applicable' | 'unknown';
  ccStatus: 'received' | 'partial' | 'pending' | 'not_applicable' | 'unknown';
  societyRegistered: boolean | null;
  amenityKeys: string[];
  description: string | null;
  isPublished: boolean;
  propertiesCount: number;
  listingsCount: number;
  availableRent: number;
  availableSale: number;
  updatedAt: Date;
}

export async function listBuildings(session: Session): Promise<BuildingRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({
        id: buildings.id, name: buildings.name, slug: buildings.slug, microMarketId: buildings.microMarketId, marketName: microMarkets.name,
        developerId: buildings.developerId, developerName: developers.name, address: buildings.address, landmark: buildings.landmark,
        pincode: buildings.pincode, lat: buildings.lat, lng: buildings.lng, yearBuilt: buildings.yearBuilt, totalFloors: buildings.totalFloors,
        wings: buildings.wings, unitsCount: buildings.unitsCount, ocStatus: buildings.ocStatus, ccStatus: buildings.ccStatus,
        societyRegistered: buildings.societyRegistered, amenityKeys: buildings.amenityKeys, description: buildings.description,
        isPublished: buildings.isPublished, updatedAt: buildings.updatedAt,
        propertiesCount: sql<number>`(select count(*)::int from properties p where p.building_id = ${buildings.id} and p.deleted_at is null)`,
        listingsCount: sql<number>`(select count(*)::int from listings l where l.building_id = ${buildings.id} and l.deleted_at is null)`,
        availableRent: sql<number>`(select count(*)::int from listings l where l.building_id = ${buildings.id} and l.deleted_at is null and l.status = 'available' and l.listing_type in ('rent','lease'))`,
        availableSale: sql<number>`(select count(*)::int from listings l where l.building_id = ${buildings.id} and l.deleted_at is null and l.status = 'available' and l.listing_type not in ('rent','lease'))`,
      })
      .from(buildings)
      .innerJoin(microMarkets, eq(microMarkets.id, buildings.microMarketId))
      .leftJoin(developers, eq(developers.id, buildings.developerId))
      .where(isNull(buildings.deletedAt))
      .orderBy(asc(buildings.name));
    return rows;
  });
}

export interface BuildingListing {
  id: string;
  code: string;
  title: string;
  listingType: string;
  status: string;
  bhk: number | null;
  carpetSqft: number | null;
  pricePaise: number | null;
  rentPaiseMonthly: number | null;
  isPublished: boolean;
}
export interface BuildingOwner { contactId: string; fullName: string; relation: string; unitLabel: string }
export interface BuildingDocument { id: string; kind: string; name: string | null; listingCode: string | null; verified: boolean; expiresAt: string | null }
export interface BuildingDetail { listings: BuildingListing[]; owners: BuildingOwner[] | null; documents: BuildingDocument[] }

/** Society and title papers that describe the building, not the person (no PAN, Aadhaar or cheques). */
export const BUILDING_DOC_KINDS = ['oc', 'cc', 'society_noc', 'index_ii', 'title_deed', 'property_tax_receipt', 'rera_certificate'] as const;

/** Data for the building panel's Listings and Owners tabs (loaded lazily when a tab opens). */
export async function buildingDetail(session: Session, id: string): Promise<BuildingDetail> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const ls = await tx
      .select({
        id: listings.id, code: listings.code, title: listings.title, listingType: listings.listingType, status: listings.status, bhk: listings.bhk,
        carpetSqft: listings.carpetSqft, pricePaise: listings.pricePaise, rentPaiseMonthly: listings.rentPaiseMonthly, isPublished: listings.isPublished,
      })
      .from(listings)
      .where(and(eq(listings.buildingId, id), isNull(listings.deletedAt)))
      .orderBy(desc(listings.updatedAt))
      .limit(200);
    let owners: BuildingOwner[] | null = null;
    if (can(session, 'owners', 'view')) {
      const scope = scopeWhere(session, 'owners', 'view', contacts.ownerUserId);
      const os = await tx
        .select({ contactId: contacts.id, fullName: contacts.fullName, relation: propertyOwners.relation, wing: properties.wing, floor: properties.floorNumber, bhk: properties.bhk, type: properties.propertyType })
        .from(propertyOwners)
        .innerJoin(properties, eq(properties.id, propertyOwners.propertyId))
        .innerJoin(contacts, eq(contacts.id, propertyOwners.contactId))
        .where(and(eq(properties.buildingId, id), isNull(propertyOwners.deletedAt), isNull(contacts.deletedAt), scope))
        .orderBy(asc(contacts.fullName));
      owners = os.map((o) => ({
        contactId: o.contactId,
        fullName: o.fullName,
        relation: o.relation,
        unitLabel: [o.wing ? `Wing ${o.wing}` : null, o.floor !== null ? `Floor ${o.floor}` : null, o.bhk ? `${o.bhk} BHK` : o.type].filter(Boolean).join(', '),
      }));
    }
    const docs = await tx
      .select({ id: listingDocuments.id, kind: listingDocuments.kind, name: media.originalName, listingCode: listings.code, verifiedAt: listingDocuments.verifiedAt, expiresAt: listingDocuments.expiresAt })
      .from(listingDocuments)
      .innerJoin(media, eq(media.id, listingDocuments.mediaId))
      .leftJoin(listings, eq(listings.id, listingDocuments.listingId))
      .leftJoin(properties, eq(properties.id, listingDocuments.propertyId))
      .where(
        and(
          isNull(listingDocuments.deletedAt),
          inArray(listingDocuments.kind, [...BUILDING_DOC_KINDS]),
          or(eq(listings.buildingId, id), eq(properties.buildingId, id)),
        ),
      )
      .orderBy(asc(listingDocuments.kind), desc(listingDocuments.createdAt))
      .limit(200);
    const documents = docs.map((d) => ({ id: d.id, kind: d.kind, name: d.name, listingCode: d.listingCode, verified: d.verifiedAt !== null, expiresAt: d.expiresAt ? d.expiresAt.toISOString() : null }));
    return { listings: ls, owners, documents };
  });
}
