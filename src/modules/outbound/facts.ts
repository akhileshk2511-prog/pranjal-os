// Batch loader for eligibility facts (contacts, latest consent per purpose, live suppressions).
import 'server-only';
import { and, inArray, isNull, sql } from 'drizzle-orm';
import { pgArray } from './sql';
import type { Tx } from '@/db/client';
import { contacts, suppressionList } from '@/db/schema';
import { addressFor, checkEligibility, type OutChannel, type Purpose, type RecipientFacts, type SkipReason } from './eligibility';

export interface ContactFacts extends RecipientFacts {
  contactId: string;
  fullName: string;
  firstName: string | null;
}

export async function loadFacts(tx: Tx, channel: OutChannel, contactIds: string[]): Promise<Map<string, ContactFacts>> {
  const out = new Map<string, ContactFacts>();
  if (!contactIds.length) return out;
  const rows = await tx
    .select({
      id: contacts.id, fullName: contacts.fullName, firstName: contacts.firstName, primaryPhone: contacts.primaryPhone,
      whatsappPhone: contacts.whatsappPhone, primaryEmail: contacts.primaryEmail, doNotContact: contacts.doNotContact, dnd: contacts.dnd,
    })
    .from(contacts)
    .where(and(inArray(contacts.id, contactIds), isNull(contacts.deletedAt)));
  const consentRows = await tx.execute<{ contact_id: string; purpose: string; status: 'granted' | 'withdrawn' }>(sql`
    select distinct on (contact_id, purpose) contact_id, purpose::text as purpose, status::text as status
    from contact_consents where contact_id = any(${pgArray(contactIds)}::uuid[])
    order by contact_id, purpose, captured_at desc`);
  const consents = new Map<string, Record<string, 'granted' | 'withdrawn'>>();
  for (const r of consentRows) {
    const m = consents.get(r.contact_id) ?? {};
    m[r.purpose] = r.status;
    consents.set(r.contact_id, m);
  }
  const addresses = rows.map((r) => addressFor(channel, r)).filter((a): a is string => !!a);
  const sups = addresses.length
    ? await tx
        .select({ value: suppressionList.value, reason: suppressionList.reason, channel: suppressionList.channel })
        .from(suppressionList)
        .where(and(inArray(suppressionList.value, addresses), isNull(suppressionList.deletedAt), sql`(${suppressionList.expiresAt} is null or ${suppressionList.expiresAt} > now())`))
    : [];
  for (const r of rows) {
    const address = addressFor(channel, r);
    out.set(r.id, {
      contactId: r.id,
      fullName: r.fullName,
      firstName: r.firstName,
      address,
      doNotContact: r.doNotContact,
      dnd: r.dnd,
      consents: consents.get(r.id) ?? {},
      suppressions: sups.filter((s) => s.value === address).map((s) => ({ reason: s.reason, channel: s.channel })),
    });
  }
  return out;
}

export function eligibilityOf(channel: OutChannel, purpose: Purpose, f: ContactFacts | undefined): { ok: true } | { ok: false; reason: SkipReason } {
  if (!f) return { ok: false, reason: 'invalid' };
  return checkEligibility(channel, purpose, f);
}
