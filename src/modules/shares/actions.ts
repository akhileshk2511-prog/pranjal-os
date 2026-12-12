'use server';
import { after } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { matches } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { publishActivity } from '@/modules/timeline/write';
import type { TimelineItem } from '@/modules/timeline/types';
import { shareMatchesInput, shareListingsInput } from './schema';
import { shareListings } from './service';
import type { ShareResult } from './types';

/** Share one or more listings with a lead or contact over WhatsApp, email or SMS, with tracked links. */
export const shareListingsAction = action(
  { module: 'inbox', perm: 'create', input: shareListingsInput, audit: { action: 'send', entityType: 'tracked_links' } },
  async ({ tx, session, input, setAudit }) => {
    const { result, activity } = await shareListings(tx, { orgId: session.orgId, userId: session.userId }, input);
    if (!result.ok) throw new ActionError(result.message);
    if (activity) after(() => publishActivity(session.orgId, activity));
    setAudit({ entityId: result.messageId, summary: `Shared ${result.links.length} listing(s) on ${input.channel}` });
    return result;
  },
);

export interface ShareMatchesSummary {
  sent: number;
  failed: number;
  skipped: { leadId: string | null; reason: string }[];
  links: number;
}

/** Bulk share from the matches panel: groups the selected matches by lead, one message per lead. */
export const shareMatches = action(
  { module: 'inbox', perm: 'create', input: shareMatchesInput, audit: { action: 'send', entityType: 'matches' } },
  async ({ tx, session, input, setAudit }): Promise<ShareMatchesSummary> => {
    const rows = await tx
      .select({ id: matches.id, leadId: matches.leadId, listingId: matches.listingId })
      .from(matches)
      .where(and(eq(matches.organisationId, session.orgId), inArray(matches.id, input.matchIds)));
    const byLead = new Map<string, string[]>();
    for (const r of rows) {
      if (!r.listingId) continue;
      byLead.set(r.leadId, [...(byLead.get(r.leadId) ?? []), r.listingId]);
    }
    if (!byLead.size) throw new ActionError('Nothing to share');
    const out: ShareMatchesSummary = { sent: 0, failed: 0, skipped: [], links: 0 };
    const activities: TimelineItem[] = [];
    for (const [leadId, listingIds] of byLead) {
      // Ten links per message at most; larger selections go out as several messages.
      for (let i = 0; i < listingIds.length; i += 10) {
        const { result, activity }: { result: ShareResult; activity: TimelineItem | null } = await shareListings(
          tx,
          { orgId: session.orgId, userId: session.userId },
          { leadId, listingIds: listingIds.slice(i, i + 10), channel: input.channel, message: input.message },
        );
        if (!result.ok) {
          out.skipped.push({ leadId, reason: result.message });
          break;
        }
        if (result.status === 'failed') out.failed += 1;
        else out.sent += 1;
        out.links += result.links.length;
        if (activity) activities.push(activity);
      }
    }
    after(async () => {
      for (const a of activities) await publishActivity(session.orgId, a);
    });
    setAudit({ summary: `Bulk share: ${out.sent} sent, ${out.skipped.length} skipped, ${out.links} links` });
    return out;
  },
);
