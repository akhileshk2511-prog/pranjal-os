'use server';
// Read endpoints for client components (detail panel lazy tabs, refresh after mutations).
import { requireSession } from '@/lib/auth';
import { getListing, listListings } from './queries';
import { listFiltersInput, type ListFilters } from './schema';
import type { ListingDetail, ListingRow } from './types';

export async function fetchListingDetail(idOrCode: string): Promise<ListingDetail | null> {
  const session = await requireSession();
  if (typeof idOrCode !== 'string' || idOrCode.length > 64) return null;
  return getListing(session, idOrCode);
}

export async function fetchListings(filters: ListFilters = {}): Promise<ListingRow[]> {
  const session = await requireSession();
  const parsed = listFiltersInput.safeParse(filters);
  return listListings(session, parsed.success ? parsed.data : {});
}
