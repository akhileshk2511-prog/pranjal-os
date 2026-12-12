'use server';
import { z } from 'zod';
import { action } from '@/lib/action';
import { suggestListingPriceTx } from './service';

export const suggestPriceAction = action({ module: 'listings', perm: 'view', input: z.object({ listing: z.string().min(3).max(64) }) }, async ({ tx, session, input }) => {
  const r = await suggestListingPriceTx(tx, session, input.listing);
  if (!r) return null;
  return { suggestion: r.suggestion, explanation: r.explanation, listingCode: r.listingCode };
});
