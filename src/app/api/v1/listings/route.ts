// GET /api/v1/listings: published listings, paginated. Same visibility rules as the public website.
import { and, count, desc, eq, gte, inArray, isNull, type SQL } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { listings, microMarkets } from '@/db/schema';
import { apiError, auditApi, authenticateApi } from '@/modules/api-keys/auth';
import { listingPath, siteUrl } from '@/modules/site/urls';
import { fieldErrors, listingsQuery } from '../_lib/schemas';

const PUBLIC_STATUSES = ['available', 'on_hold', 'under_offer'] as const;
const TYPE_MAP = { rent: ['rent'], sale: ['resale', 'new_project'], lease: ['lease', 'pre_leased'] } as const;

export async function GET(req: Request): Promise<Response> {
  const auth = await authenticateApi(req, 'listings:read');
  if (!auth.ok) return auth.response;
  const { principal, headers } = auth;
  const q = listingsQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return apiError(422, 'invalid_query', 'Check the query parameters', { fields: fieldErrors(q.error) }, headers);
  const { page, per_page, type, updated_since } = q.data;

  const where: SQL[] = [eq(listings.isPublished, true), isNull(listings.deletedAt), inArray(listings.status, [...PUBLIC_STATUSES])];
  if (type) where.push(inArray(listings.listingType, [...TYPE_MAP[type]]));
  if (updated_since) where.push(gte(listings.updatedAt, new Date(updated_since)));

  const { rows, total } = await withOrg({ orgId: principal.orgId }, async (tx) => {
    const [t] = await tx.select({ n: count() }).from(listings).where(and(...where));
    const rows = await tx
      .select({
        code: listings.code, title: listings.title, status: listings.status, listingType: listings.listingType, propertyType: listings.propertyType,
        slug: listings.slug, bhk: listings.bhk, carpetSqft: listings.carpetSqft, pricePaise: listings.pricePaise, rentPaise: listings.rentPaiseMonthly,
        locality: microMarkets.name, localitySlug: microMarkets.slug, publishedAt: listings.publishedAt,
      })
      .from(listings)
      .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
      .where(and(...where))
      .orderBy(desc(listings.publishedAt), desc(listings.id))
      .limit(per_page)
      .offset((page - 1) * per_page);
    return { rows, total: t?.n ?? 0 };
  });

  await auditApi(principal, { action: 'export', entityType: 'listings', summary: `API key ${principal.name} listed ${rows.length} listings (page ${page})`, req });
  const rupees = (p: number | bigint | null) => (p == null ? null : Math.round(Number(p) / 100));
  return Response.json(
    {
      data: rows.map((r) => ({
        code: r.code,
        title: r.title,
        status: r.status,
        listing_type: r.listingType,
        property_type: r.propertyType,
        bhk: r.bhk,
        carpet_sqft: r.carpetSqft == null ? null : Number(r.carpetSqft),
        price_inr: rupees(r.pricePaise),
        rent_inr_monthly: rupees(r.rentPaise),
        locality: r.locality,
        url: siteUrl(listingPath({ propertyType: r.propertyType, localitySlug: r.localitySlug, slug: r.slug })),
        published_at: r.publishedAt ? r.publishedAt.toISOString() : null,
      })),
      page,
      per_page,
      total,
    },
    { headers },
  );
}
