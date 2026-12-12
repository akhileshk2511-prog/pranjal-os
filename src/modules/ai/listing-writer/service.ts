// Listing copy from the listing's facts. A draft that fails the fair-housing guard is retried once with a stricter
// prompt and otherwise replaced by the fact-only offline copy, so an agent never sees discriminatory text.
import 'server-only';
import { eq } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { buildings, listings, microMarkets } from '@/db/schema';
import { assertAiQuota, json, recordAiOutput } from '@/integrations/llm';
import { buildListingPrompt, copyIssues, LISTING_PROMPT_VERSION, LISTING_SYSTEM, listingCopySchema, mockListingCopy, type ListingCopy, type ListingFacts, type ListingLang } from './logic';

export async function loadListingFacts(tx: Tx, listingId: string): Promise<ListingFacts | null> {
  const [l] = await tx
    .select({
      listingType: listings.listingType,
      propertyType: listings.propertyType,
      bhk: listings.bhk,
      carpetSqft: listings.carpetSqft,
      furnishing: listings.furnishing,
      floorNumber: listings.floorNumber,
      parkingCount: listings.parkingCount,
      pricePaise: listings.pricePaise,
      rentPaiseMonthly: listings.rentPaiseMonthly,
      depositPaise: listings.depositPaise,
      availableFrom: listings.availableFrom,
      petPolicy: listings.petPolicy,
      area: microMarkets.name,
      building: buildings.name,
    })
    .from(listings)
    .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
    .leftJoin(buildings, eq(buildings.id, listings.buildingId))
    .where(eq(listings.id, listingId))
    .limit(1);
  if (!l) return null;
  return { ...l, carpetSqft: l.carpetSqft == null ? null : Number(l.carpetSqft), availableFrom: l.availableFrom ? String(l.availableFrom) : null };
}

export async function generateListingCopy(
  tx: Tx,
  o: { orgId: string; userId: string; listingId: string; lang: ListingLang },
): Promise<{ id: string; copy: ListingCopy; lang: ListingLang; provider: string; retried: boolean }> {
  const facts = await loadListingFacts(tx, o.listingId);
  if (!facts) throw new Error('Listing not found');
  await assertAiQuota(tx, o.orgId);
  const ask = (strict: boolean) =>
    json(
      { task: 'listing_copy', promptVersion: LISTING_PROMPT_VERSION, system: LISTING_SYSTEM, prompt: buildListingPrompt(facts, o.lang, strict), maxTokens: 1500, effort: 'low' },
      { schema: listingCopySchema, mock: () => mockListingCopy(facts, o.lang) },
    );
  let r = await ask(false);
  let retried = false;
  if (copyIssues(r.data).length) {
    retried = true;
    r = await ask(true);
  }
  const copy = copyIssues(r.data).length ? mockListingCopy(facts, o.lang) : r.data;
  const id = await recordAiOutput(tx, {
    orgId: o.orgId,
    userId: o.userId,
    kind: 'listing_copy',
    subjectType: 'listing',
    subjectId: o.listingId,
    usage: r,
    output: { ...copy, lang: o.lang, retried },
    inputRefs: [{ table: 'listings', id: o.listingId, fields: ['type', 'size', 'price', 'area'] }],
  });
  return { id, copy, lang: o.lang, provider: r.provider, retried };
}
