// WhatsApp thank-you with the visitor's top matches.
//   With matches and an agent: tracked listing share (shares/service shareListings) sent as that agent, so opens
//   flow back to the lead timeline and ping the agent.
//   Otherwise: a plain service message through outbound/send (thank-you, plus direct listing links if any).
// Both run the consent, DND and suppression checks of the outbound layer, and only reach a real provider when
// LIVE_MODE=true; in development the WhatsApp adapter is the mock. Runs inside a savepoint so a failed send never
// loses the walk-in. setThankYouSender() swaps the whole thing (tests).
import 'server-only';
import type { Tx } from '@/db/client';
import { eligibilityOf, loadFacts } from '@/modules/outbound/facts';
import { sendOutbound } from '@/modules/outbound/send';
import { shareListings } from '@/modules/shares/service';
import { recordActivity } from '@/modules/timeline/write';
import type { TimelineItem } from '@/modules/timeline/types';
import { thankYouText } from './service';

export interface ThankYouListing {
  id: string;
  code: string;
  title: string;
  priceLabel: string;
  url: string;
}

export interface ThankYouInput {
  orgId: string;
  orgName: string;
  leadId: string;
  contactId: string;
  toE164: string;
  firstName: string;
  agentUserId: string | null;
  agentName: string | null;
  listings: ThankYouListing[];
}

export interface ThankYouResult {
  sent: boolean;
  messageId: string | null;
  activity: TimelineItem | null;
  /** Why nothing went out (opted out, DND, no consent, provider error). */
  skipped?: string;
}

export type ThankYouSender = (tx: Tx, input: ThankYouInput) => Promise<ThankYouResult>;

export const defaultThankYouSender: ThankYouSender = async (tx, i) => {
  try {
    return await tx.transaction(async (sp) => {
      if (i.listings.length && i.agentUserId) {
        const n = i.listings.length;
        const out = await shareListings(sp, { orgId: i.orgId, userId: i.agentUserId }, {
          leadId: i.leadId,
          listingIds: i.listings.map((l) => l.id),
          channel: 'whatsapp',
          message: `thank you for visiting ${i.orgName} today. ${n === 1 ? 'Here is a home' : `Here are ${n} homes`} that fit what you told us:`,
        });
        if (!out.result.ok) return { sent: false, messageId: null, activity: null, skipped: out.result.message };
        return { sent: out.result.status !== 'failed', messageId: out.result.messageId, activity: out.activity, ...(out.result.error ? { skipped: out.result.error } : {}) };
      }

      const facts = (await loadFacts(sp, 'whatsapp', [i.contactId])).get(i.contactId);
      const ok = eligibilityOf('whatsapp', 'service', facts);
      if (!ok.ok) return { sent: false, messageId: null, activity: null, skipped: ok.reason };
      const body = thankYouText(i.orgName, i.firstName, i.listings, i.agentName);
      const res = await sendOutbound(sp, { orgId: i.orgId, actorUserId: i.agentUserId, channel: 'whatsapp', contactId: i.contactId, leadId: i.leadId, address: facts!.address ?? i.toE164, body });
      const activity = await recordActivity(sp, {
        orgId: i.orgId,
        type: i.listings.length ? 'listing_shared' : 'whatsapp',
        subjectType: 'lead',
        subjectId: i.leadId,
        leadId: i.leadId,
        contactId: i.contactId,
        title: i.listings.length ? `Walk-in thank-you sent on WhatsApp with ${i.listings.length} matching listings` : 'Walk-in thank-you sent on WhatsApp',
        body: res.status === 'failed' ? `Not delivered: ${res.error ?? 'provider error'}` : body,
        meta: { channel: 'whatsapp', messageId: res.messageId, status: res.status, listingCodes: i.listings.map((l) => l.code), auto: true },
        refTable: 'messages',
        refId: res.messageId,
      });
      return { sent: res.status !== 'failed', messageId: res.messageId, activity, ...(res.error ? { skipped: res.error } : {}) };
    });
  } catch (e) {
    console.error('[walkins] thank-you send failed', e);
    return { sent: false, messageId: null, activity: null, skipped: 'error' };
  }
};

let sender: ThankYouSender = defaultThankYouSender;

/** Swap the sender (tests, a different provider). null restores the default. */
export function setThankYouSender(s: ThankYouSender | null): void {
  sender = s ?? defaultThankYouSender;
}

export function thankYouSender(): ThankYouSender {
  return sender;
}
