// Listing reads (DAL). Every query runs inside withOrg so RLS applies, and is scoped by RBAC.
import 'server-only';
import { and, asc, desc, eq, gte, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import {
  buildings, contacts, listingDocuments, listingMedia, listingPublications, listings, media, microMarkets, priceHistory,
  properties, propertyOwners, users,
} from '@/db/schema';
import { publicMediaUrl, storage } from '@/integrations/storage';
import type { Session } from '@/lib/auth/types';
import { applyFieldMask, can, scopeFor } from '@/lib/rbac';
import type { CertStatus } from './constants';
import type { ListFilters } from './schema';
import type { ListingDetail, ListingFormOptions, ListingMediaItem, ListingRow } from './types';

const ownerCol = sql`coalesce(${listings.agentUserId}, ${listings.createdBy})`;

type Variants = Record<string, { key: string; width: number; format: string }> | null;

/** Best URL for a size: webp variant closest above the target width, else the original. */
export function variantUrl(storageKey: string, variants: Variants, target: number): string {
  if (variants) {
    const webp = Object.values(variants).filter((v) => v.format === 'webp').sort((a, b) => a.width - b.width);
    const pick = webp.find((v) => v.width >= target) ?? webp[webp.length - 1];
    if (pick) return publicMediaUrl(pick.key);
  }
  return publicMediaUrl(storageKey);
}

/** Whether this session may edit this listing (edit scope vs owner). */
export function canEditListing(session: Session, ownerId: string | null): boolean {
  const scope = scopeFor(session, 'listings', 'edit');
  if (!scope) return false;
  if (scope === 'all') return true;
  if (ownerId === session.userId) return true;
  return scope !== 'own'; // team/branch checks are enforced in the action with SQL; UI hint stays permissive
}

/** Rows this session may act on for a permission, by listing owner (agent, else creator). undefined = no limit. */
function scopeSql(session: Session, action: 'view' | 'edit' | 'delete'): SQL | undefined {
  const scope = scopeFor(session, 'listings', action);
  if (!scope) return sql`false`;
  if (scope === 'all') return undefined;
  if (scope === 'own') return sql`${ownerCol} = ${session.userId}`;
  if (scope === 'team') {
    if (session.teamIds.length === 0) return sql`${ownerCol} = ${session.userId}`;
    const ids = sql.join(session.teamIds.map((id) => sql`${id}::uuid`), sql`, `);
    return sql`(${ownerCol} = ${session.userId} or ${ownerCol} in (select tm.user_id from team_members tm where tm.team_id in (${ids}) and tm.deleted_at is null))`;
  }
  if (!session.branchId) return sql`${ownerCol} = ${session.userId}`;
  return sql`${ownerCol} in (select u.id from users u where u.branch_id = ${session.branchId} and u.deleted_at is null)`;
}

/** SQL condition: rows this session can edit. Used by actions to refuse out-of-scope writes. */
export function editableWhere(session: Session, action: 'edit' | 'delete' = 'edit'): SQL | undefined {
  return scopeSql(session, action);
}

function viewScopeSql(session: Session): SQL | undefined {
  return scopeSql(session, 'view');
}

const coverSub = sql<string | null>`(
  select m.storage_key from listing_media lm join media m on m.id = lm.media_id
  where lm.listing_id = ${listings.id} and lm.deleted_at is null and lm.role = 'photo'
  order by lm.is_cover desc, lm.position asc limit 1)`;
const coverVariantsSub = sql<Variants>`(
  select m.variants from listing_media lm join media m on m.id = lm.media_id
  where lm.listing_id = ${listings.id} and lm.deleted_at is null and lm.role = 'photo'
  order by lm.is_cover desc, lm.position asc limit 1)`;
const coverBlurSub = sql<string | null>`(
  select m.blur_data_url from listing_media lm join media m on m.id = lm.media_id
  where lm.listing_id = ${listings.id} and lm.deleted_at is null and lm.role = 'photo'
  order by lm.is_cover desc, lm.position asc limit 1)`;
const photoCountSub = sql<number>`(select count(*)::int from listing_media lm where lm.listing_id = ${listings.id} and lm.deleted_at is null and lm.role = 'photo')`;

const rowSelect = {
  id: listings.id,
  code: listings.code,
  slug: listings.slug,
  title: listings.title,
  listingType: listings.listingType,
  status: listings.status,
  propertyType: listings.propertyType,
  segment: listings.segment,
  bhk: listings.bhk,
  carpetSqft: listings.carpetSqft,
  pricePaise: listings.pricePaise,
  rentPaiseMonthly: listings.rentPaiseMonthly,
  depositPaise: listings.depositPaise,
  pricePerSqftPaise: listings.pricePerSqftPaise,
  furnishing: listings.furnishing,
  floorNumber: listings.floorNumber,
  microMarketId: listings.microMarketId,
  microMarketName: microMarkets.name,
  microMarketSlug: microMarkets.slug,
  buildingId: listings.buildingId,
  buildingName: buildings.name,
  agentUserId: listings.agentUserId,
  createdBy: listings.createdBy,
  agentName: users.fullName,
  isPublished: listings.isPublished,
  featured: listings.featured,
  exclusive: listings.exclusive,
  photoReady: listings.photoReady,
  availableFrom: listings.availableFrom,
  lat: listings.lat,
  lng: listings.lng,
  verifiedAt: listings.verifiedAt,
  updatedAt: listings.updatedAt,
  createdAt: listings.createdAt,
  coverKey: coverSub,
  coverVariants: coverVariantsSub,
  coverBlur: coverBlurSub,
  photoCount: photoCountSub,
};

function toRow(session: Session, r: Record<string, unknown>): ListingRow {
  const x = r as {
    id: string; code: string; slug: string; title: string; listingType: ListingRow['listingType']; status: ListingRow['status'];
    propertyType: ListingRow['propertyType']; segment: ListingRow['segment']; bhk: number | null; carpetSqft: number | null;
    pricePaise: number | null; rentPaiseMonthly: number | null; depositPaise: number | null; pricePerSqftPaise: number | null;
    furnishing: ListingRow['furnishing']; floorNumber: number | null; microMarketId: string; microMarketName: string | null;
    microMarketSlug: string | null; buildingId: string | null; buildingName: string | null; agentUserId: string | null; createdBy: string | null;
    agentName: string | null; isPublished: boolean; featured: boolean; exclusive: boolean; photoReady: boolean; availableFrom: string | null;
    lat: number | string | null; lng: number | string | null; verifiedAt: Date | null; updatedAt: Date; createdAt: Date;
    coverKey: string | null; coverVariants: Variants; coverBlur: string | null; photoCount: number | null;
  };
  const owner = x.agentUserId ?? x.createdBy;
  return {
    id: x.id, code: x.code, slug: x.slug, title: x.title, listingType: x.listingType, status: x.status,
    propertyType: x.propertyType, segment: x.segment, bhk: x.bhk, carpetSqft: x.carpetSqft,
    pricePaise: x.pricePaise, rentPaiseMonthly: x.rentPaiseMonthly, depositPaise: x.depositPaise, pricePerSqftPaise: x.pricePerSqftPaise,
    furnishing: x.furnishing, floorNumber: x.floorNumber, microMarketId: x.microMarketId,
    microMarketName: x.microMarketName ?? '', microMarketSlug: x.microMarketSlug ?? '',
    buildingId: x.buildingId, buildingName: x.buildingName, agentUserId: x.agentUserId, agentName: x.agentName,
    isPublished: x.isPublished, featured: x.featured, exclusive: x.exclusive, photoReady: x.photoReady,
    photoCount: Number(x.photoCount ?? 0),
    coverUrl: x.coverKey ? variantUrl(x.coverKey, x.coverVariants, 480) : null,
    coverBlur: x.coverBlur,
    availableFrom: x.availableFrom,
    lat: x.lat == null ? null : Number(x.lat), lng: x.lng == null ? null : Number(x.lng),
    verifiedAt: x.verifiedAt ? new Date(x.verifiedAt).toISOString() : null,
    updatedAt: new Date(x.updatedAt).toISOString(), createdAt: new Date(x.createdAt).toISOString(),
    canEdit: canEditListing(session, owner),
  };
}

function filterWhere(session: Session, f: ListFilters): SQL[] {
  const w: SQL[] = [isNull(listings.deletedAt) as SQL];
  const scope = viewScopeSql(session);
  if (scope) w.push(scope);
  if (f.q) {
    const q = f.q.trim();
    const like = `%${q.replace(/[%_]/g, '')}%`;
    w.push(
      or(
        sql`${listings.search} @@ websearch_to_tsquery('simple', ${q})`,
        ilike(listings.title, like),
        ilike(listings.code, like),
        sql`${listings.buildingId} in (select b.id from buildings b where b.name ilike ${like})`,
      ) as SQL,
    );
  }
  if (f.type?.length) w.push(inArray(listings.listingType, f.type));
  if (f.status?.length) w.push(inArray(listings.status, f.status));
  if (f.propertyType?.length) w.push(inArray(listings.propertyType, f.propertyType));
  if (f.microMarketId?.length) {
    w.push(
      or(
        inArray(listings.microMarketId, f.microMarketId),
        sql`${listings.microMarketId} in (select mm.id from micro_markets mm where mm.parent_id in (${sql.join(f.microMarketId.map((id) => sql`${id}::uuid`), sql`, `)}))`,
      ) as SQL,
    );
  }
  if (f.bhk?.length) {
    const fourPlus = f.bhk.includes(4);
    const exact = f.bhk.filter((b) => b < 4);
    const parts: SQL[] = [];
    if (exact.length) parts.push(inArray(listings.bhk, exact));
    if (fourPlus) parts.push(gte(listings.bhk, 4));
    if (parts.length) w.push(or(...parts) as SQL);
  }
  if (f.furnishing?.length) w.push(inArray(listings.furnishing, f.furnishing));
  const amount = sql`coalesce(${listings.rentPaiseMonthly}, ${listings.pricePaise})`;
  if (f.minPaise != null) w.push(sql`${amount} >= ${f.minPaise}`);
  if (f.maxPaise != null) w.push(sql`${amount} <= ${f.maxPaise}`);
  if (f.agentUserId?.length) w.push(inArray(listings.agentUserId, f.agentUserId));
  if (f.mine) w.push(sql`${ownerCol} = ${session.userId}`);
  if (f.buildingId) w.push(eq(listings.buildingId, f.buildingId));
  if (f.ownerContactId) {
    w.push(sql`${listings.propertyId} in (select po.property_id from property_owners po where po.contact_id = ${f.ownerContactId} and po.deleted_at is null)`);
  }
  if (f.published != null) w.push(eq(listings.isPublished, f.published));
  return w;
}

async function selectRows(tx: Tx, where: SQL[], limit: number) {
  return tx
    .select(rowSelect)
    .from(listings)
    .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
    .leftJoin(buildings, eq(buildings.id, listings.buildingId))
    .leftJoin(users, eq(users.id, listings.agentUserId))
    .where(and(...where))
    .orderBy(desc(listings.updatedAt))
    .limit(limit);
}

export async function listListings(session: Session, filters: ListFilters = {}): Promise<ListingRow[]> {
  if (!can(session, 'listings', 'view')) return [];
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await selectRows(tx, filterWhere(session, filters), filters.limit ?? 2000);
    return rows.map((r) => toRow(session, r as unknown as Record<string, unknown>));
  });
}

export async function countListingsByStatus(session: Session): Promise<Record<string, number>> {
  if (!can(session, 'listings', 'view')) return {};
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const scope = viewScopeSql(session);
    const rows = await tx
      .select({ status: listings.status, n: sql<number>`count(*)::int` })
      .from(listings)
      .where(and(isNull(listings.deletedAt), scope))
      .groupBy(listings.status);
    return Object.fromEntries(rows.map((r) => [r.status, r.n]));
  });
}

export async function listingMediaItems(tx: Tx, listingId: string): Promise<ListingMediaItem[]> {
  const rows = await tx
    .select({
      id: listingMedia.id, mediaId: listingMedia.mediaId, role: listingMedia.role, roomTag: listingMedia.roomTag,
      caption: listingMedia.caption, position: listingMedia.position, isCover: listingMedia.isCover,
      storageKey: media.storageKey, variants: media.variants, blur: media.blurDataUrl, width: media.width, height: media.height,
    })
    .from(listingMedia)
    .innerJoin(media, eq(media.id, listingMedia.mediaId))
    .where(and(eq(listingMedia.listingId, listingId), isNull(listingMedia.deletedAt)))
    .orderBy(asc(listingMedia.position), asc(listingMedia.createdAt));
  return rows.map((r) => ({
    id: r.id, mediaId: r.mediaId, role: r.role, roomTag: r.roomTag, caption: r.caption, position: r.position, isCover: r.isCover,
    url: variantUrl(r.storageKey, r.variants as Variants, 1600),
    thumbUrl: variantUrl(r.storageKey, r.variants as Variants, 480),
    blur: r.blur, width: r.width, height: r.height, processed: !!r.variants,
  }));
}

export async function getListing(session: Session, idOrCode: string): Promise<ListingDetail | null> {
  if (!can(session, 'listings', 'view')) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const isUuid = /^[0-9a-f-]{36}$/i.test(idOrCode);
    const where = [...filterWhere(session, {}), isUuid ? eq(listings.id, idOrCode) : eq(listings.code, idOrCode.toUpperCase())];
    const [base] = await selectRows(tx, where, 1);
    if (!base) return null;
    const row = toRow(session, base as unknown as Record<string, unknown>);
    const [l] = await tx.select().from(listings).where(eq(listings.id, row.id));
    const [p] = await tx.select().from(properties).where(eq(properties.id, l!.propertyId));
    const [owner] = await tx
      .select({ contactId: contacts.id, fullName: contacts.fullName, phone: contacts.primaryPhone, email: contacts.primaryEmail, relation: propertyOwners.relation })
      .from(propertyOwners)
      .innerJoin(contacts, eq(contacts.id, propertyOwners.contactId))
      .where(and(eq(propertyOwners.propertyId, l!.propertyId), isNull(propertyOwners.deletedAt)))
      .orderBy(desc(propertyOwners.isPrimary))
      .limit(1);
    const mediaItems = await listingMediaItems(tx, row.id);
    const history = await tx
      .select({ field: priceHistory.field, oldPaise: priceHistory.oldPaise, newPaise: priceHistory.newPaise, at: priceHistory.createdAt })
      .from(priceHistory)
      .where(eq(priceHistory.listingId, row.id))
      .orderBy(desc(priceHistory.createdAt))
      .limit(20);
    const docs = await tx
      .select({ id: listingDocuments.id, kind: listingDocuments.kind, name: media.originalName, bucket: media.bucket, key: media.storageKey, verifiedAt: listingDocuments.verifiedAt })
      .from(listingDocuments)
      .innerJoin(media, eq(media.id, listingDocuments.mediaId))
      .where(and(or(eq(listingDocuments.listingId, row.id), eq(listingDocuments.propertyId, l!.propertyId)), isNull(listingDocuments.deletedAt)));
    const pubs = await tx
      .select({ channel: listingPublications.channel, status: listingPublications.status, publishedAt: listingPublications.publishedAt })
      .from(listingPublications)
      .where(and(eq(listingPublications.listingId, row.id), isNull(listingPublications.deletedAt)));

    const maskedOwner = owner
      ? (applyFieldMask(session, 'contacts', { primaryPhone: owner.phone, primaryEmail: owner.email }) as { primaryPhone: string | null; primaryEmail: string | null })
      : null;
    const showUnit = can(session, 'listings', 'edit');
    const seo = (l!.seo ?? {}) as { title?: string; description?: string };
    return {
      ...row,
      propertyId: l!.propertyId,
      description: l!.description,
      highlights: l!.highlights,
      priceQualifier: l!.priceQualifier,
      maintenanceIncluded: l!.maintenanceIncluded,
      brokerageTerms: l!.brokerageTerms,
      brokeragePercent: l!.brokeragePercent,
      brokerageMonths: l!.brokerageMonths,
      lockInMonths: l!.lockInMonths,
      preferredTenants: l!.preferredTenants,
      petPolicy: l!.petPolicy,
      internalNotes: l!.internalNotes,
      videoUrl: l!.videoUrl,
      tourUrl: l!.tourUrl,
      reelUrl: l!.reelUrl,
      headline: l!.headline,
      seoTitle: seo.title ?? null,
      seoDescription: seo.description ?? null,
      displayPriceRule: l!.displayPriceRule,
      hideUnitNumber: l!.hideUnitNumber,
      publishedAt: l!.publishedAt ? l!.publishedAt.toISOString() : null,
      photoReadiness: l!.photoReadiness,
      previousPricePaise: l!.previousPricePaise,
      property: {
        wing: p!.wing,
        unitNumber: showUnit ? p!.unitNumber : null,
        totalFloors: p!.totalFloors,
        bathrooms: p!.bathrooms,
        balconies: p!.balconies,
        builtUpSqft: p!.builtUpSqft,
        superBuiltUpSqft: p!.superBuiltUpSqft,
        facing: p!.facing,
        view: p!.view,
        furnishingInventory: p!.furnishingInventory,
        coveredParking: p!.coveredParking,
        openParking: p!.openParking,
        ageYears: p!.ageYears,
        ocStatus: p!.ocStatus,
        ccStatus: p!.ccStatus,
        address: p!.address,
        maintenancePaiseMonthly: p!.maintenancePaiseMonthly,
        propertyTaxPaiseYearly: p!.propertyTaxPaiseYearly,
        amenityKeys: p!.amenityKeys,
        keysLocation: p!.keysLocation,
        workstations: p!.workstations,
        cabins: p!.cabins,
        powerLoadKw: p!.powerLoadKw,
      },
      owner: owner
        ? { contactId: owner.contactId, fullName: owner.fullName, phone: maskedOwner!.primaryPhone ?? null, email: maskedOwner!.primaryEmail ?? null, relation: owner.relation }
        : null,
      media: mediaItems,
      priceHistory: history.map((h) => ({ field: h.field, oldPaise: h.oldPaise, newPaise: h.newPaise, at: h.at.toISOString() })),
      documents: docs.map((d) => ({ id: d.id, kind: d.kind, name: d.name, url: storage().url(d.bucket as 'private-docs', d.key), verifiedAt: d.verifiedAt ? d.verifiedAt.toISOString() : null })),
      publications: pubs.map((x) => ({ channel: x.channel, status: x.status, publishedAt: x.publishedAt ? x.publishedAt.toISOString() : null })),
    };
  });
}

export async function listingFormOptions(session: Session): Promise<ListingFormOptions> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const parent = sql<string | null>`(select p.name from micro_markets p where p.id = ${microMarkets.parentId})`;
    const mm = await tx
      .select({ id: microMarkets.id, name: microMarkets.name, slug: microMarkets.slug, parentName: parent, lat: microMarkets.lat, lng: microMarkets.lng })
      .from(microMarkets)
      .where(isNull(microMarkets.deletedAt))
      .orderBy(asc(microMarkets.position), asc(microMarkets.name));
    const bs = await tx
      .select({
        id: buildings.id, name: buildings.name, microMarketId: buildings.microMarketId, totalFloors: buildings.totalFloors,
        yearBuilt: buildings.yearBuilt, ocStatus: buildings.ocStatus, amenityKeys: buildings.amenityKeys, lat: buildings.lat, lng: buildings.lng, address: buildings.address,
      })
      .from(buildings)
      .where(isNull(buildings.deletedAt))
      .orderBy(asc(buildings.name));
    const agents = await tx
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(and(isNull(users.deletedAt), eq(users.isActive, true)))
      .orderBy(asc(users.fullName));
    const owners = can(session, 'owners', 'view') || can(session, 'contacts', 'view')
      ? await tx
          .select({ id: contacts.id, fullName: contacts.fullName, phone: contacts.primaryPhone })
          .from(contacts)
          .where(and(isNull(contacts.deletedAt), sql`${contacts.roles} && array['owner','landlord']::contact_role[]`))
          .orderBy(asc(contacts.fullName))
          .limit(2000)
      : [];
    const year = new Date().getFullYear();
    return {
      microMarkets: mm.map((m) => ({ ...m, lat: m.lat == null ? null : Number(m.lat), lng: m.lng == null ? null : Number(m.lng) })),
      buildings: bs.map((b) => ({
        id: b.id, name: b.name, microMarketId: b.microMarketId, totalFloors: b.totalFloors,
        ageYears: b.yearBuilt ? Math.max(0, year - b.yearBuilt) : null, ocStatus: b.ocStatus as CertStatus, amenityKeys: b.amenityKeys,
        lat: b.lat == null ? null : Number(b.lat), lng: b.lng == null ? null : Number(b.lng), address: b.address,
      })),
      agents,
      owners: owners.map((o) => {
        const m = applyFieldMask(session, 'contacts', { primaryPhone: o.phone }) as { primaryPhone: string | null };
        return { id: o.id, fullName: o.fullName, phone: m.primaryPhone ?? null };
      }),
    };
  });
}

