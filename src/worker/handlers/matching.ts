// Worker handlers for match recomputes (queues match.listing and match.requirement).
import type { Job } from 'pg-boss';
import { withOrg } from '@/db/client';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { computeForListing, computeForRequirement } from '@/modules/matching/queries';

export async function matchListing(jobs: Job<QueuePayloads['match.listing']>[]): Promise<void> {
  for (const job of jobs) {
    const { orgId, listingId } = job.data;
    const s = await withOrg({ orgId }, (tx) => computeForListing(tx, orgId, listingId));
    if (s.ms > 200) console.warn(`[match.listing] ${listingId} took ${Math.round(s.ms)} ms for ${s.candidates} candidates`);
  }
}

export async function matchRequirement(jobs: Job<QueuePayloads['match.requirement']>[]): Promise<void> {
  for (const job of jobs) {
    const { orgId, requirementId } = job.data;
    const s = await withOrg({ orgId }, (tx) => computeForRequirement(tx, orgId, requirementId));
    if (s.ms > 200) console.warn(`[match.requirement] ${requirementId} took ${Math.round(s.ms)} ms for ${s.candidates} candidates`);
  }
}
