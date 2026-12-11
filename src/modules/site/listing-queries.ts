// Public listing detail reads. Cached with 'use cache' and tagged so PMS edits (updateTag/revalidateTag
// with tags.listing(id)) refresh the page within seconds. Runs inside withOrg so RLS applies.
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { amenities, buildings, listingMedia, listings, media, microMarkets, projects, properties, users } from '@/db/schema';
import { variantUrl } from '@/modules/listings/queries';
import { tags } from '@/lib/cache/tags';
import { listingPath } from './urls';
import { siteOrgId } from './org';
import type { CardImage, CardListing } from './types';
import type { PublicListing, PublicPhoto } from '@/components/site/listing/types';

type Variants = Record<string, { key: string; width: number; format: string }> | null;

/** Statuses that keep a public page (sold/rented stay live with a banner, noindex). */
const PUBLIC_STATUSES = ['available', 'on_hold', 'under_offer', 'sold', 'rented'] as const;
export const INDEXABLE_STATUSES = new Set(['available', 'on_hold', 'under_offer']);

/** Image URL: seed placeholders are static files; uploads use the processed WebP variant. */
export function publicImageSrc(bucket: string, storageKey: string, variants: Variants, target = 1600): string {
  if (bucket === 'seed') return `/${storageKey.split('#')[0]}`;
  return variantUrl(storageKey, variants, target);
}

const round3 = (n: number | null): number | null => (n == null ? null : Math.round(n * 1000) / 1000);
const iso = (d: Date | string | null | undefined): string | null => (d ? new Date(d).toISOString() : null);

const ROOM_LABEL: Record<string, string> = {
  living: 'Living room', kitchen: 'Kitchen', bedroom_1: 'Bedroom', bedroom_2: 'Second bedroom', bedroom_3: 'Third bedroom',
  bathroom: 'Bathroom', balcony: 'Balcony', view: 'View', building: 'Building', amenity: 'Amenity', exterior: 'Exterior',
};

/** Full public detail for a short code, or null when unpublished, draft or unknown. */
export async function getPublicListing(code: string): Promise<PublicListing | null> {
  'use cache';
  cacheLife('days');
  const orgId = await siteOrgId();
  cacheTag(tags.orgSite(orgId), `listing-code:${code}`);
  return withOrg({ orgId }, async (tx) => {
    const [r] = await tx
      .select({ l: listings, p: properties, mm: { id: microMarkets.id, name: microMarkets.name, slug: microMarkets.slug } })
      .from(listings)
      .innerJoin(properties, eq(properties.id, listings.propertyId))
      .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
      .where(and(eq(listings.code, code.toUpperCase()), eq(listings.isPublished, true), isNull(listings.deletedAt), inArray(listings.status, [...PUBLIC_STATUSES])))
      .limit(1);
    if (!r) return null;
    const { l, p, mm } = r;
    cacheTag(tags.listing(l.id), tags.locality(mm.slug));

    const [b] = l.buildingId ? await tx.select().from(buildings).where(eq(buildings.id, l.buildingId)).limit(1) : [];
    if (b) cacheTag(tags.building(b.slug));
    const [pr] = l.projectId ? await tx.select().from(projects).where(eq(projects.id, l.projectId)).limit(1) : [];
    if (pr) cacheTag(tags.project(pr.slug));

    const mediaRows = await tx
      .select({
        role: listingMedia.role, roomTag: listingMedia.roomTag, caption: listingMedia.caption, alt: listingMedia.alt, isCover: listingMedia.isCover,
        isActual: listingMedia.isActualPhoto, bucket: media.bucket, key: media.storageKey, variants: media.variants, blur: media.blurDataUrl,
        width: media.width, height: media.height, mediaAlt: media.alt,
      })
      .from(listingMedia)
      .innerJoin(media, eq(media.id, listingMedia.mediaId))
      .where(and(eq(listingMedia.listingId, l.id), isNull(listingMedia.deletedAt), eq(listingMedia.isPublic, true)))
      .orderBy(desc(listingMedia.isCover), asc(listingMedia.position), asc(listingMedia.createdAt));

    const toPhoto = (m: (typeof mediaRows)[number], i: number): PublicPhoto => ({
      src: publicImageSrc(m.bucket, m.key, m.variants as Variants),
      blur: m.blur,
      width: m.width ?? 1600,
      height: m.height ?? 1067,
      alt: m.alt ?? m.mediaAlt ?? `${l.title}, ${m.roomTag ? (ROOM_LABEL[m.roomTag] ?? m.roomTag.replace(/_/g, ' ')) : `photo ${i + 1}`}`,
      isActualPhoto: m.isActual,
      roomTag: m.roomTag,
      caption: m.caption,
    });
    const photos = mediaRows.filter((m) => m.role === 'photo').map(toPhoto);
    const floorPlans = mediaRows.filter((m) => m.role === 'floor_plan').map(toPhoto);

    const keys = Array.from(new Set([...(p.amenityKeys ?? []), ...(b?.amenityKeys ?? []), ...(pr?.amenityKeys ?? [])]));
    const am = keys.length
      ? await tx.select({ key: amenities.key, name: amenities.name }).from(amenities).where(inArray(amenities.key, keys)).orderBy(asc(amenities.name))
      : [];

    const [agent] = l.agentUserId
      ? await tx
          .select({ name: users.fullName, display: users.displayName, title: users.title, avatarUrl: users.avatarUrl, languages: users.languages, active: users.isActive })
          .from(users)
          .where(eq(users.id, l.agentUserId))
          .limit(1)
      : [];

    return {
      id: l.id,
      code: l.code,
      slug: l.slug,
      path: listingPath({ propertyType: l.propertyType, localitySlug: mm.slug, slug: l.slug }),
      title: l.title,
      headline: l.headline,
      description: l.description,
      highlights: l.highlights ?? [],
      listingType: l.listingType,
      status: l.status,
      segment: l.segment,
      propertyType: l.propertyType,
      bhk: l.bhk ?? p.bhk,
      bathrooms: p.bathrooms,
      balconies: p.balconies,
      carpetSqft: l.carpetSqft ?? p.carpetSqft,
      builtUpSqft: p.builtUpSqft,
      superBuiltUpSqft: p.superBuiltUpSqft,
      pricePaise: l.pricePaise,
      rentPaiseMonthly: l.rentPaiseMonthly,
      depositPaise: l.depositPaise,
      maintenanceIncluded: l.maintenanceIncluded,
      maintenancePaiseMonthly: p.maintenancePaiseMonthly,
      propertyTaxPaiseYearly: p.propertyTaxPaiseYearly,
      priceQualifier: l.priceQualifier,
      pricePerSqftPaise: l.pricePerSqftPaise,
      displayPriceRule: l.displayPriceRule,
      previousPricePaise: l.previousPricePaise,
      availableFrom: l.availableFrom ? String(l.availableFrom) : null,
      availableNow: l.availableFrom ? new Date(String(l.availableFrom)).getTime() <= Date.now() : false,
      lockInMonths: l.lockInMonths,
      preferredTenants: (l.preferredTenants ?? []).filter((t) => t !== 'any'),
      petPolicy: l.petPolicy,
      furnishing: l.furnishing ?? p.furnishing,
      furnishingItems: (p.furnishingInventory ?? []).length,
      floorNumber: l.floorNumber ?? p.floorNumber,
      totalFloors: p.totalFloors ?? b?.totalFloors ?? null,
      facing: p.facing,
      view: p.view,
      coveredParking: p.coveredParking ?? 0,
      openParking: p.openParking ?? 0,
      ageYears: p.ageYears ?? (b?.yearBuilt ? Math.max(0, new Date().getFullYear() - b.yearBuilt) : null),
      ocStatus: p.ocStatus,
      ccStatus: p.ccStatus,
      workstations: p.workstations,
      cabins: p.cabins,
      powerLoadKw: p.powerLoadKw,
      exclusive: l.exclusive,
      verifiedAt: iso(l.verifiedAt),
      lastVisitedAt: iso(l.lastVisitedAt),
      publishedAt: iso(l.publishedAt),
      updatedAt: iso(l.updatedAt)!,
      lat: round3(l.lat ?? p.lat ?? b?.lat ?? null),
      lng: round3(l.lng ?? p.lng ?? b?.lng ?? null),
      locality: mm,
      building: b
        ? { name: b.name, slug: b.slug, isPublished: b.isPublished, yearBuilt: b.yearBuilt, totalFloors: b.totalFloors, ocStatus: b.ocStatus, landmark: b.landmark, description: b.description }
        : null,
      project: pr
        ? { name: pr.name, slug: pr.slug, reraNumbers: pr.reraNumbers ?? [], reraCheckedAt: iso(pr.reraCheckedAt), possessionDate: pr.possessionDate ? String(pr.possessionDate) : null, status: pr.status, isPublished: pr.isPublished }
        : null,
      amenities: am,
      photos,
      floorPlans,
      videoUrl: l.videoUrl,
      tourUrl: l.tourUrl,
      reelUrl: l.reelUrl,
      agent: agent && agent.active ? { name: agent.display ?? agent.name, title: agent.title, avatarUrl: agent.avatarUrl, languages: agent.languages ?? [] } : null,
    } satisfies PublicListing;
  });
}

/** Params for generateStaticParams: every published listing, so all detail pages prebuild. */
export async function publishedListingParams(): Promise<{ type: string; locality: string; slug: string }[]> {
  'use cache';
  cacheLife('hours');
  const orgId = await siteOrgId();
  cacheTag(tags.orgSite(orgId), tags.sitemap('listings'));
  const { propertyTypeSegment } = await import('./urls');
  return withOrg({ orgId }, async (tx) => {
    const rows = await tx
      .select({ slug: listings.slug, type: listings.propertyType, mm: microMarkets.slug })
      .from(listings)
      .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
      .where(and(eq(listings.isPublished, true), isNull(listings.deletedAt), inArray(listings.status, [...PUBLIC_STATUSES])));
    return rows.map((r) => ({ type: propertyTypeSegment(r.type), locality: r.mm, slug: r.slug }));
  });
}

/** Similar listings: same purpose, same micro-market first, then nearest price. */
export async function similarListings(listingId: string, limit = 6): Promise<CardListing[]> {
  'use cache';
  cacheLife('hours');
  const orgId = await siteOrgId();
  cacheTag(tags.orgSite(orgId), tags.listing(listingId));
  return withOrg({ orgId }, async (tx) => {
    const [base] = await tx
      .select({ type: listings.listingType, segment: listings.segment, mm: listings.microMarketId, price: listings.pricePaise, rent: listings.rentPaiseMonthly, bhk: listings.bhk })
      .from(listings)
      .where(eq(listings.id, listingId))
      .limit(1);
    if (!base) return [];
    const rental = base.type === 'rent' || base.type === 'lease';
    const amount = rental ? base.rent : base.price;
    const amtCol = rental ? listings.rentPaiseMonthly : listings.pricePaise;
    const typeSet = rental ? ['rent', 'lease'] : ['resale', 'new_project', 'pre_leased', 'redevelopment'];
    const rows = await tx
      .select({
        l: listings,
        mmName: microMarkets.name,
        mmSlug: microMarkets.slug,
        bName: buildings.name,
        photoCount: sql<number>`(select count(*)::int from ${listingMedia} lm where lm.listing_id = ${listings.id} and lm.deleted_at is null and lm.role = 'photo')`,
        hasPlan: sql<boolean>`exists(select 1 from ${listingMedia} lm where lm.listing_id = ${listings.id} and lm.deleted_at is null and lm.role = 'floor_plan')`,
        coverBucket: sql<string | null>`(select m.bucket from ${listingMedia} lm join ${media} m on m.id = lm.media_id where lm.listing_id = ${listings.id} and lm.deleted_at is null order by lm.is_cover desc, lm.position asc limit 1)`,
        coverKey: sql<string | null>`(select m.storage_key from ${listingMedia} lm join ${media} m on m.id = lm.media_id where lm.listing_id = ${listings.id} and lm.deleted_at is null order by lm.is_cover desc, lm.position asc limit 1)`,
        coverVariants: sql<Variants>`(select m.variants from ${listingMedia} lm join ${media} m on m.id = lm.media_id where lm.listing_id = ${listings.id} and lm.deleted_at is null order by lm.is_cover desc, lm.position asc limit 1)`,
        coverBlur: sql<string | null>`(select m.blur_data_url from ${listingMedia} lm join ${media} m on m.id = lm.media_id where lm.listing_id = ${listings.id} and lm.deleted_at is null order by lm.is_cover desc, lm.position asc limit 1)`,
      })
      .from(listings)
      .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
      .leftJoin(buildings, eq(buildings.id, listings.buildingId))
      .where(
        and(
          ne(listings.id, listingId),
          eq(listings.isPublished, true),
          isNull(listings.deletedAt),
          eq(listings.status, 'available'),
          eq(listings.segment, base.segment),
          inArray(listings.listingType, typeSet as (typeof listings.$inferSelect)['listingType'][]),
        ),
      )
      .orderBy(
        sql`case when ${listings.microMarketId} = ${base.mm} then 0 else 1 end`,
        sql`case when ${listings.bhk} = ${base.bhk ?? -1} then 0 else 1 end`,
        sql`abs(coalesce(${amtCol}, 0) - ${amount ?? 0})`,
      )
      .limit(limit);
    const weekAgo = Date.now() - 7 * 86400_000;
    return rows.map(({ l, ...x }): CardListing => {
      const image: CardImage | null = x.coverKey
        ? { src: publicImageSrc(x.coverBucket ?? '', x.coverKey, x.coverVariants, 960), blur: x.coverBlur, width: 1600, height: 1067, alt: l.title, isActualPhoto: true }
        : null;
      const reduced = l.previousPricePaise && l.pricePaise && l.previousPricePaise > l.pricePaise ? l.previousPricePaise - l.pricePaise : null;
      return {
        id: l.id,
        code: l.code,
        href: listingPath({ propertyType: l.propertyType, localitySlug: x.mmSlug, slug: l.slug }),
        title: l.title,
        listingType: l.listingType,
        segment: l.segment,
        propertyType: l.propertyType,
        status: l.status,
        bhk: l.bhk,
        carpetSqft: l.carpetSqft,
        pricePaise: l.pricePaise,
        rentPaiseMonthly: l.rentPaiseMonthly,
        depositPaise: l.depositPaise,
        pricePerSqftPaise: l.pricePerSqftPaise,
        displayPriceRule: l.displayPriceRule,
        priceQualifier: l.priceQualifier,
        furnishing: l.furnishing,
        localityName: x.mmName,
        localitySlug: x.mmSlug,
        buildingName: x.bName,
        lat: round3(l.lat),
        lng: round3(l.lng),
        image,
        photoCount: x.photoCount,
        hasVideo: !!(l.videoUrl || l.reelUrl || l.tourUrl),
        hasFloorPlan: x.hasPlan,
        isNew: !!l.publishedAt && new Date(l.publishedAt).getTime() > weekAgo,
        priceReducedPaise: reduced,
        verified: !!l.verifiedAt,
        exclusive: l.exclusive,
        featured: l.featured,
        publishedAt: iso(l.publishedAt),
      };
    });
  });
}
