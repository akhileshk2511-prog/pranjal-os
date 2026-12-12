'use server';
// Listing writer action. Returns a draft; the agent decides whether to put it into the form.
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { aiOutputs, listings } from '@/db/schema';
import { LlmError } from '@/integrations/llm';
import { action, ActionError } from '@/lib/action';
import { LISTING_LANGS } from './logic';
import { generateListingCopy } from './service';

export const writeListingCopy = action(
  { module: 'listings', perm: 'edit', input: z.object({ listingId: z.string().uuid(), lang: z.enum(LISTING_LANGS) }) },
  async ({ tx, session, input }) => {
    const [l] = await tx.select({ id: listings.id }).from(listings).where(eq(listings.id, input.listingId)).limit(1);
    if (!l) throw new ActionError('Save the listing first, then ask for copy');
    try {
      return await generateListingCopy(tx, { orgId: session.orgId, userId: session.userId, listingId: l.id, lang: input.lang });
    } catch (e) {
      if (e instanceof LlmError) throw new ActionError(e.message);
      throw e;
    }
  },
);

/** Marks a listing copy draft as used (or edited) when the agent puts it into the form. */
export const markListingCopyUsed = action(
  { module: 'listings', perm: 'edit', input: z.object({ id: z.string().uuid(), edited: z.boolean().default(false) }) },
  async ({ tx, session, input }) => {
    await tx
      .update(aiOutputs)
      .set({ status: input.edited ? 'edited' : 'accepted', acceptedBy: session.userId, updatedAt: new Date() })
      .where(and(eq(aiOutputs.id, input.id), eq(aiOutputs.kind, 'listing_copy'), eq(aiOutputs.status, 'draft')));
    return { id: input.id };
  },
);
