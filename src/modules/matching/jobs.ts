// Match recompute triggers. Lanes call enqueueMatchRecompute after a listing or requirement changes;
// the worker runs computeForListing / computeForRequirement in an org-scoped transaction.
import 'server-only';
import { enqueue } from '@/lib/jobs';

export type MatchSubject = 'listing' | 'requirement';

/**
 * Queue a recompute. De-duplicated per subject for 5 s, so a burst of edits runs once.
 * `id` is a listing id, or a lead id for 'requirement' (requirements live on leads).
 */
export async function enqueueMatchRecompute(kind: MatchSubject, id: string, orgId: string): Promise<void> {
  const opts = { singletonKey: `${kind}:${id}`, singletonSeconds: 5, priority: 5 };
  if (kind === 'listing') await enqueue('match.listing', { orgId, listingId: id }, opts);
  else await enqueue('match.requirement', { orgId, requirementId: id }, opts);
}
