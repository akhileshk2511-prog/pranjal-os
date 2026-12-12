// Unsubscribe: withdraw consent for the channel (DPDP record) and add a suppression row so every sender skips it.
import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { contactConsents, contacts, suppressionList } from '@/db/schema';
import { recordActivity, publishActivity } from '@/modules/timeline/write';
import { addressFor } from './eligibility';
import { verifyUnsubscribeToken } from './signing';

export async function unsubscribeByToken(token: string, source = 'unsubscribe_link'): Promise<{ ok: boolean; channel?: string }> {
  const p = verifyUnsubscribeToken(token);
  if (!p) return { ok: false };
  const activity = await withOrg({ orgId: p.orgId }, async (tx) => {
    const [c] = await tx
      .select({ id: contacts.id, primaryPhone: contacts.primaryPhone, whatsappPhone: contacts.whatsappPhone, primaryEmail: contacts.primaryEmail })
      .from(contacts)
      .where(and(eq(contacts.id, p.contactId), isNull(contacts.deletedAt)))
      .limit(1);
    if (!c) return null;
    await tx.insert(contactConsents).values({ organisationId: p.orgId, contactId: c.id, purpose: p.channel, status: 'withdrawn', source, evidence: { text: 'Unsubscribed with the link in a message' } });
    const value = addressFor(p.channel, c);
    if (value) {
      await tx
        .insert(suppressionList)
        .values({ organisationId: p.orgId, channel: p.channel, value, reason: 'opt_out', source })
        .onConflictDoNothing();
    }
    return recordActivity(tx, {
      orgId: p.orgId,
      type: 'system',
      subjectType: 'contact',
      subjectId: c.id,
      contactId: c.id,
      title: `Unsubscribed from ${p.channel === 'email' ? 'email' : p.channel === 'sms' ? 'SMS' : 'WhatsApp'} marketing`,
      meta: { source },
    });
  });
  if (activity) await publishActivity(p.orgId, activity);
  return { ok: !!activity, channel: p.channel };
}

export function isValidUnsubscribeToken(token: string): boolean {
  return !!verifyUnsubscribeToken(token);
}
