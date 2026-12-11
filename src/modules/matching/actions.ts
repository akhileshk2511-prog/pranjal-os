'use server';
// Server actions for the Matches panel. Reads are scoped by RLS; recompute is on demand.
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { matches } from '@/db/schema';
import { action } from '@/lib/action';
import { computeForListing, computeForRequirement, matchesForListing, matchesForRequirement, type MatchRow } from './queries';

const subject = z
  .object({
    listingId: z.uuid().optional(),
    requirementId: z.uuid().optional(),
    refresh: z.boolean().optional(),
  })
  .refine((v) => !!v.listingId !== !!v.requirementId, 'Pass either listingId or requirementId');

export const getMatches = action(
  { module: 'matching', perm: 'view', input: subject },
  async ({ tx, session, input }): Promise<{ rows: MatchRow[]; ms: number | null }> => {
    let ms: number | null = null;
    if (input.listingId) {
      if (input.refresh) ms = (await computeForListing(tx, session.orgId, input.listingId)).ms;
      return { rows: await matchesForListing(tx, input.listingId), ms };
    }
    if (input.refresh) ms = (await computeForRequirement(tx, session.orgId, input.requirementId!)).ms;
    return { rows: await matchesForRequirement(tx, input.requirementId!), ms };
  },
);

export const setMatchStatus = action(
  {
    module: 'matching',
    perm: 'edit',
    input: z.object({
      ids: z.array(z.uuid()).min(1).max(500),
      status: z.enum(['new', 'interested', 'rejected', 'dismissed']),
    }),
    audit: { action: 'update', entityType: 'matches' },
  },
  async ({ tx, input, setAudit }) => {
    const rows = await tx
      .update(matches)
      .set({ status: input.status })
      .where(inArray(matches.id, input.ids))
      .returning({ id: matches.id });
    setAudit({ entityId: rows[0]?.id ?? null, summary: `${rows.length} matches marked ${input.status}` });
    return { updated: rows.length };
  },
);

/** M7 replaces this with tracked WhatsApp shares. For now it records who shared what. */
export const markMatchesShared = action(
  {
    module: 'matching',
    perm: 'edit',
    input: z.object({ ids: z.array(z.uuid()).min(1).max(500) }),
    audit: { action: 'send', entityType: 'matches' },
  },
  async ({ tx, session, input, setAudit }) => {
    const rows = await tx
      .update(matches)
      .set({ status: 'shared', sharedAt: new Date(), sharedBy: session.userId })
      .where(and(eq(matches.organisationId, session.orgId), inArray(matches.id, input.ids)))
      .returning({ id: matches.id });
    setAudit({ entityId: rows[0]?.id ?? null, summary: `Shared ${rows.length} matches (share link arrives in M7)` });
    return { shared: rows.length };
  },
);
