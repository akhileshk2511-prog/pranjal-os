// Partner registers a client: duplicate checks, the protection window, and a lead routed like any other enquiry.
import 'server-only';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { pgArray } from '@/modules/outbound/sql';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { leads, partnerRegistrations, partners } from '@/db/schema';
import { captureLead } from '@/modules/leads/capture';
import { recordActivity } from '@/modules/timeline/write';
import type { PortalViewer } from '../tenant/viewer';
import { decideRegistration, mobileKey, protectionUntil, type DirectLead, type LiveRegistration } from './service';

export const registerClientInput = z
  .object({
    name: z.string().trim().min(2, 'Enter the client name').max(120),
    phone: z.string().trim().min(10, 'Enter a 10 digit mobile number').max(20),
    email: z.email('Enter a valid email').max(200).optional().or(z.literal('').transform(() => undefined)),
    projectId: z.uuid().optional().or(z.literal('').transform(() => undefined)),
    listingCode: z.string().trim().max(40).optional().or(z.literal('').transform(() => undefined)),
    intent: z.enum(['buy', 'rent', 'invest']).default('buy'),
    note: z.string().trim().max(500).optional(),
    consent: z.literal(true, { error: 'Confirm the client agreed to be contacted' }),
  })
  .refine((v) => mobileKey(v.phone) !== null, { path: ['phone'], message: 'Enter a valid Indian mobile number' });
export type RegisterClientInput = z.input<typeof registerClientInput>;

export type RegisterResult =
  | { status: 'accepted'; registrationId: string; leadCode: string; protectionUntil: string }
  | { status: 'already_yours'; protectionUntil: string | null }
  | { status: 'duplicate'; reason: 'other_partner' | 'direct_client'; registrationId: string };

export async function registerClientFor(v: PortalViewer, raw: RegisterClientInput, now: Date = new Date()): Promise<RegisterResult> {
  if (!v.partnerId) throw new Error('Not a partner account');
  const input = registerClientInput.parse(raw);
  const key = mobileKey(input.phone)!;

  type Pre = { done: RegisterResult } | { done?: undefined; partner: { id: string; kind: 'co_broker' | 'channel_partner'; status: string; firm: string }; listingId: string | null };
  const pre = await withOrg({ orgId: v.orgId, userId: null }, async (tx): Promise<Pre> => {
    const [partner] = await tx
      .select({ id: partners.id, kind: partners.kind, status: partners.status, firm: partners.firmName })
      .from(partners)
      .where(and(eq(partners.id, v.partnerId!), isNull(partners.deletedAt)))
      .limit(1);
    if (!partner) throw new Error('Partner not found');
    if (partner.status === 'suspended') throw new Error('Your partner account is paused. Please call your relationship manager.');
    let listingId: string | null = null;
    if (input.listingCode) {
      const rows = await tx.execute<{ id: string }>(sql`
        select l.id from listings l join partner_listing_shares s on s.listing_id = l.id and s.deleted_at is null
        where l.code = ${input.listingCode.toUpperCase()} and l.deleted_at is null
          and (s.visibility = 'network' or (s.visibility = 'selected_partners' and s.partner_id = ${partner.id})) limit 1`);
      listingId = rows[0]?.id ?? null;
      if (!listingId) throw new Error('That listing code is not shared with you');
    }
    // Serialise registrations for the same mobile so two partners cannot both win a race.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`partner-reg:${v.orgId}:${key}`}))`);
    const contacts = await tx.execute<{ id: string }>(sql`
      select id from contacts where phone_normalized = ${key} and deleted_at is null order by created_at limit 5`);
    const contactIds = contacts.map((c) => c.id);
    let existing: LiveRegistration[] = [];
    let direct: DirectLead[] = [];
    if (contactIds.length) {
      const regs = await tx.execute<{ partner_id: string; outcome: LiveRegistration['outcome']; protection_until: string | null }>(sql`
        select partner_id, outcome::text as outcome, protection_until from partner_registrations
        where contact_id = any(${pgArray(contactIds)}::uuid[]) and deleted_at is null and outcome in ('accepted', 'submitted', 'converted')`);
      existing = regs.map((r) => ({ partnerId: r.partner_id, outcome: r.outcome, protectionUntil: r.protection_until }));
      const ls = await tx.execute<{ partner_id: string | null; status: string; last_activity_at: string | null; created_at: string }>(sql`
        select coalesce(channel_partner_id, co_broker_partner_id) as partner_id, status::text as status, last_activity_at, created_at
        from leads where contact_id = any(${pgArray(contactIds)}::uuid[]) and deleted_at is null`);
      direct = ls.map((l) => ({ partnerId: l.partner_id, status: l.status, lastActivityAt: l.last_activity_at, createdAt: l.created_at }));
    }
    const decision = decideRegistration(partner.id, existing, direct, now);
    if (decision.kind === 'duplicate') {
      // Keep a record so the partner and their manager can see the attempt; the client stays with whoever had them.
      const [row] = await tx
        .insert(partnerRegistrations)
        .values({
          organisationId: v.orgId,
          partnerId: partner.id,
          contactId: contactIds[0]!,
          projectId: input.projectId ?? null,
          listingId,
          outcome: 'duplicate',
          decidedAt: now,
          note: decision.reason === 'other_partner' ? 'Another partner registered this client first' : 'Client already in touch with us directly',
        })
        .returning({ id: partnerRegistrations.id });
      return { done: { status: 'duplicate', reason: decision.reason, registrationId: row!.id } };
    }
    if (decision.kind === 'already_yours') {
      return { done: { status: 'already_yours', protectionUntil: decision.until ? new Date(decision.until).toISOString() : null } };
    }
    return { partner, listingId };
  });
  if (pre.done) return pre.done;

  const source = pre.partner.kind === 'co_broker' ? 'co_broker' : 'channel_partner';
  const lead = await captureLead({
    orgId: v.orgId,
    source,
    sourceDetail: pre.partner.firm.slice(0, 200),
    kind: 'enquiry',
    listingId: pre.listingId ?? undefined,
    name: input.name,
    phone: `+91${key}`,
    email: input.email,
    message: input.note,
    intent: input.intent,
    consentSource: 'partner_portal:registration',
    consent: { purposes: ['data_processing', 'transactional', 'calls', 'whatsapp'], noticeVersion: 'partner-v1', text: 'Partner confirmed the client agreed to be contacted by Pranjal Properties.' },
  });

  const until = protectionUntil(now);
  const regId = await withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const set = pre.partner.kind === 'co_broker' ? { coBrokerPartnerId: pre.partner.id } : { channelPartnerId: pre.partner.id };
    await tx.update(leads).set(set).where(eq(leads.id, lead.leadId));
    if (input.projectId) {
      await tx.execute(sql`update leads set project_ids = array(select distinct unnest(coalesce(project_ids, '{}'::uuid[]) || ${pgArray([input.projectId])}::uuid[])) where id = ${lead.leadId}`);
    }
    const [row] = await tx
      .insert(partnerRegistrations)
      .values({
        organisationId: v.orgId,
        partnerId: pre.partner.id,
        leadId: lead.leadId,
        contactId: lead.contactId,
        projectId: input.projectId ?? null,
        listingId: pre.listingId,
        outcome: 'accepted',
        protectionUntil: until,
        decidedAt: now,
        note: input.note ?? null,
      })
      .returning({ id: partnerRegistrations.id });
    await recordActivity(tx, {
      orgId: v.orgId,
      type: 'system',
      subjectType: 'lead',
      subjectId: lead.leadId,
      leadId: lead.leadId,
      contactId: lead.contactId,
      title: `Registered by partner ${pre.partner.firm}`,
      body: `Protected until ${until.toISOString().slice(0, 10)}`,
      meta: { partnerId: pre.partner.id, registrationId: row!.id },
      refTable: 'partner_registrations',
      refId: row!.id,
    });
    return row!.id;
  });
  return { status: 'accepted', registrationId: regId, leadCode: lead.leadCode, protectionUntil: until.toISOString() };
}
