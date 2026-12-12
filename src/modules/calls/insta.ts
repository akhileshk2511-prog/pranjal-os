// Insta call: when a brand new lead is assigned, ring the owner and bridge them to the lead within seconds.
// Opt-in per org (settings.telephony.instaCall). Uses the mock adapter unless a provider is live.
import 'server-only';
import { eq } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { contacts, leads, organisations } from '@/db/schema';
import { enqueue } from '@/lib/jobs';
import { toastUser } from '@/lib/realtime/server';
import { PlaceCallError, placeCall, type TelephonySettings } from './place';

/** After-commit hook for captureLead. Cheap when the org has Insta call off. */
export async function maybeQueueInstaCall(orgId: string, leadId: string, ownerUserId: string | null): Promise<void> {
  if (!ownerUserId) return;
  const [o] = await ownerDb().select({ s: organisations.settings }).from(organisations).where(eq(organisations.id, orgId)).limit(1);
  const t = (o?.s as { telephony?: TelephonySettings } | undefined)?.telephony;
  if (!t?.instaCall) return;
  await enqueue('call.insta', { orgId, leadId, userId: ownerUserId }, { startAfter: 2, singletonKey: `insta:${leadId}`, retryLimit: 0 });
}

export async function runInstaCall(p: { orgId: string; leadId: string; userId: string }): Promise<string | null> {
  try {
    const placed = await withOrg({ orgId: p.orgId, userId: p.userId }, async (tx) => {
      const [l] = await tx
        .select({ id: leads.id, code: leads.code, contactId: leads.contactId, first: leads.firstContactedAt, phone: contacts.primaryPhone, name: contacts.fullName })
        .from(leads)
        .innerJoin(contacts, eq(contacts.id, leads.contactId))
        .where(eq(leads.id, p.leadId))
        .limit(1);
      if (!l || l.first || !l.phone) return null;
      const r = await placeCall(tx, { orgId: p.orgId, userId: p.userId, customerPhone: l.phone, leadId: l.id, contactId: l.contactId, insta: true });
      return { ...r, code: l.code, name: l.name };
    });
    if (placed) await toastUser(p.userId, { title: `Insta call: connecting you to ${placed.name}`, description: `${placed.code}. Your phone rings first.`, tone: 'info' });
    return placed?.callId ?? null;
  } catch (e) {
    if (e instanceof PlaceCallError) return null; // busy agent or blocked number: the SLA ladder takes over
    throw e;
  }
}
