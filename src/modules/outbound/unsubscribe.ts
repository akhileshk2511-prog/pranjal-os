// Unsubscribe: withdraw consent for the channel (DPDP record) and add a suppression row so every sender skips it.
import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { contactConsents, contacts, suppressionList } from '@/db/schema';
import { recordActivity, publishActivity } from '@/modules/timeline/write';
import { addressFor, type OutChannel } from './eligibility';
import { verifyUnsubscribeToken } from './signing';

/** Stop marketing to a contact on one channel. False when the contact is gone. */
export async function optOutContact(orgId: string, contactId: string, channel: OutChannel, o: { source: string; evidence: string }): Promise<boolean> {
  const activity = await withOrg({ orgId }, async (tx) => {
    const [c] = await tx
      .select({ id: contacts.id, primaryPhone: contacts.primaryPhone, whatsappPhone: contacts.whatsappPhone, primaryEmail: contacts.primaryEmail })
      .from(contacts)
      .where(and(eq(contacts.id, contactId), isNull(contacts.deletedAt)))
      .limit(1);
    if (!c) return null;
    await tx.insert(contactConsents).values({ organisationId: orgId, contactId: c.id, purpose: channel, status: 'withdrawn', source: o.source, evidence: { text: o.evidence } });
    const value = addressFor(channel, c);
    if (value) {
      await tx
        .insert(suppressionList)
        .values({ organisationId: orgId, channel, value, reason: 'opt_out', source: o.source })
        .onConflictDoNothing();
    }
    return recordActivity(tx, {
      orgId,
      type: 'system',
      subjectType: 'contact',
      subjectId: c.id,
      contactId: c.id,
      title: `Unsubscribed from ${channel === 'email' ? 'email' : channel === 'sms' ? 'SMS' : 'WhatsApp'} marketing`,
      meta: { source: o.source },
    });
  });
  if (activity) await publishActivity(orgId, activity);
  return !!activity;
}

export async function unsubscribeByToken(token: string, source = 'unsubscribe_link'): Promise<{ ok: boolean; channel?: string }> {
  const p = verifyUnsubscribeToken(token);
  if (!p) return { ok: false };
  const ok = await optOutContact(p.orgId, p.contactId, p.channel, { source, evidence: 'Unsubscribed with the link in a message' });
  return { ok, channel: p.channel };
}

export function isValidUnsubscribeToken(token: string): boolean {
  return !!verifyUnsubscribeToken(token);
}
