import 'server-only';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { emailCampaigns, listings, microMarkets } from '@/db/schema';
import { formatBhk } from '@/lib/format';
import { priceLabel } from '@/modules/shares/format';
import type { EditorListing } from './schema';

export async function listEmailCampaigns(tx: Tx) {
  return tx.select().from(emailCampaigns).where(isNull(emailCampaigns.deletedAt)).orderBy(desc(emailCampaigns.createdAt)).limit(100);
}

export async function getEmailCampaign(tx: Tx, id: string) {
  const [c] = await tx.select().from(emailCampaigns).where(and(eq(emailCampaigns.id, id), isNull(emailCampaigns.deletedAt))).limit(1);
  return c ?? null;
}

/** Recent available listings for the card picker. */
export async function pickableListings(tx: Tx): Promise<EditorListing[]> {
  const rows = await tx
    .select({ id: listings.id, code: listings.code, title: listings.title, bhk: listings.bhk, price: listings.pricePaise, rent: listings.rentPaiseMonthly, area: microMarkets.name })
    .from(listings)
    .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
    .where(and(isNull(listings.deletedAt), eq(listings.status, 'available')))
    .orderBy(sql`${listings.isPublished} desc`, desc(listings.updatedAt))
    .limit(60);
  return rows.map((r) => ({ id: r.id, label: [r.code, r.bhk != null ? formatBhk(r.bhk) : r.title, r.area, priceLabel({ pricePaise: r.price, rentPaise: r.rent })].filter(Boolean).join(', ') }));
}
