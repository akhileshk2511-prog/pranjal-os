import 'server-only';
import { asc, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { amenities, developers, microMarkets, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';

export interface MarketOption { id: string; name: string; slug: string; parentId: string | null; lat: number | null; lng: number | null }
export interface PmsOptions {
  markets: MarketOption[];
  developers: { id: string; name: string }[];
  amenities: { key: string; name: string; category: string }[];
  agents: { id: string; name: string }[];
}

/** Pick-lists shared by buildings, properties and listings forms. */
export async function pmsOptions(session: Session): Promise<PmsOptions> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [markets, devs, amen, agents] = await Promise.all([
      tx.select({ id: microMarkets.id, name: microMarkets.name, slug: microMarkets.slug, parentId: microMarkets.parentId, lat: microMarkets.lat, lng: microMarkets.lng })
        .from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.position), asc(microMarkets.name)),
      tx.select({ id: developers.id, name: developers.name }).from(developers).where(isNull(developers.deletedAt)).orderBy(asc(developers.name)),
      tx.select({ key: amenities.key, name: amenities.name, category: amenities.category }).from(amenities).where(isNull(amenities.deletedAt)).orderBy(asc(amenities.category), asc(amenities.name)),
      tx.select({ id: users.id, name: users.fullName }).from(users).where(eq(users.isActive, true)).orderBy(asc(users.fullName)),
    ]);
    return { markets, developers: devs, amenities: amen, agents };
  });
}
