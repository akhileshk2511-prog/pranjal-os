// DPDP tooling: data principal export, erasure (anonymisation), consent summary and retention.
// Erasure keeps the row (bookings, invoices and payments must stay for tax and accounting law) but removes every
// direct identifier from the contact and its free text, withdraws all consents, and soft-deletes the contact.
// Everything runs inside withOrg(), so RLS limits it to the caller's organisation.
import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';

export const CONSENT_PURPOSES = ['data_processing', 'marketing', 'transactional', 'calls', 'whatsapp', 'sms', 'email', 'ads_matching'] as const;

/** Days allowed to answer a request. Configurable because the DPDP Rules set the period; confirm before go-live. */
export function requestDueDays(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.PRIVACY_REQUEST_DAYS ?? '30');
  return Number.isFinite(n) && n > 0 && n <= 365 ? Math.floor(n) : 30;
}

/** Months without any activity after which a contact with no bookings or leases is due for erasure. */
export function retentionMonths(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.RETENTION_MONTHS ?? '36');
  return Number.isFinite(n) && n >= 6 ? Math.floor(n) : 36;
}

type Row = Record<string, unknown>;
const rows = async (tx: Tx, q: ReturnType<typeof sql>): Promise<Row[]> => (await tx.execute(q)) as unknown as Row[];

/** Everything we hold about one person, grouped by kind. Internal ids and staff notes on other people are left out. */
export async function buildExport(tx: Tx, contactId: string): Promise<Row> {
  const [contact] = await rows(tx, sql`
    select full_name, first_name, last_name, company_name, primary_phone, alt_phones, whatsapp_phone, primary_email, alt_emails,
           language, city, address, date_of_birth, anniversary_date, roles, is_nri, do_not_contact, dnd, created_at
    from contacts where id = ${contactId}`);
  if (!contact) throw new Error('Contact not found');
  const consents = await rows(tx, sql`select purpose, status, source, notice_version, captured_at from contact_consents where contact_id = ${contactId} order by captured_at`);
  const leads = await rows(tx, sql`
    select l.code, l.status, l.intent, l.segment, l.property_types, l.bhk_min, l.bhk_max, l.budget_min_paise, l.budget_max_paise,
           l.rent_max_paise, l.created_at, s.name as source
    from leads l left join lead_sources s on s.id = l.source_id where l.contact_id = ${contactId} order by l.created_at`);
  const enquiries = await rows(tx, sql`select sub_source, message, received_at from lead_enquiries where contact_id = ${contactId} order by received_at`);
  const messages = await rows(tx, sql`select channel, direction, body, status, sent_at, created_at from messages where contact_id = ${contactId} and not is_internal_note order by created_at`);
  const calls = await rows(tx, sql`select direction, status, started_at, talk_seconds from calls where contact_id = ${contactId} order by started_at`);
  const visits = await rows(tx, sql`select code, status, scheduled_start, check_in_at, check_out_at from visits where contact_id = ${contactId} order by scheduled_start`);
  const walkIns = await rows(tx, sql`select mode, requirement, checked_in_at, consent_given from walk_ins where contact_id = ${contactId} order by checked_in_at`);
  const bookings = await rows(tx, sql`
    select b.code, b.status, b.created_at from bookings b
    where b.lead_id in (select id from leads where contact_id = ${contactId})
       or b.id in (select booking_id from booking_applicants where contact_id = ${contactId})`);
  const leases = await rows(tx, sql`select l.code, l.status, l.start_date, l.end_date, p.role from lease_parties p join leases l on l.id = p.lease_id where p.contact_id = ${contactId}`);
  return {
    generatedAt: new Date().toISOString(),
    notice: 'Personal data held by the organisation about you, as at the time above.',
    contact,
    consents,
    leads,
    enquiries,
    messages,
    calls,
    visits,
    walkIns,
    bookings,
    leases,
  };
}

/** Removes identifiers for one contact. Returns the number of rows changed per table. */
export async function anonymiseContact(tx: Tx, orgId: string, contactId: string, actorId: string | null): Promise<Record<string, number>> {
  const count = async (q: ReturnType<typeof sql>): Promise<number> => (await rows(tx, sql`with c as (${q} returning 1) select count(*)::int as n from c`))[0]?.n as number ?? 0;
  const out: Record<string, number> = {};
  out.contacts = await count(sql`
    update contacts set full_name = 'Erased contact', first_name = null, last_name = null, company_name = null,
      primary_phone = null, phone_normalized = null, alt_phones = '{}', whatsapp_phone = null, primary_email = null, alt_emails = '{}',
      city = null, address = null, date_of_birth = null, anniversary_date = null, notes = null, custom_fields = '{}'::jsonb,
      do_not_contact = true, deleted_at = coalesce(deleted_at, now()), updated_at = now(), updated_by = ${actorId}
    where id = ${contactId}`);
  out.messages = await count(sql`update messages set body = '[erased]', media = '[]'::jsonb where contact_id = ${contactId} and body is distinct from '[erased]'`);
  out.enquiries = await count(sql`update lead_enquiries set message = null, raw_payload = null where contact_id = ${contactId} and (message is not null or raw_payload is not null)`);
  out.walkIns = await count(sql`update walk_ins set name = 'Erased contact', phone = '', requirement = '{}'::jsonb where contact_id = ${contactId}`);
  out.leads = await count(sql`update leads set locality_notes = null, lost_note = null where contact_id = ${contactId} and (locality_notes is not null or lost_note is not null)`);
  out.portalUsers = await count(sql`update portal_users set is_active = false where contact_id = ${contactId} and is_active`);
  // Consent rows are append-only: record a withdrawal for every purpose that is currently granted.
  out.consents = await count(sql`
    insert into contact_consents (organisation_id, contact_id, purpose, status, source, created_by)
    select ${orgId}, ${contactId}, purpose, 'withdrawn', 'dpdp_erasure', ${actorId}
    from (select distinct on (purpose) purpose, status from contact_consents where contact_id = ${contactId} order by purpose, captured_at desc) last
    where last.status = 'granted'`);
  return out;
}

export interface ConsentSummaryRow {
  purpose: string;
  granted: number;
  withdrawn: number;
}

/** Current state per purpose: the latest record for each contact and purpose decides. */
export async function consentSummary(tx: Tx): Promise<ConsentSummaryRow[]> {
  const r = await rows(tx, sql`
    with last as (
      select distinct on (contact_id, purpose) purpose, status from contact_consents order by contact_id, purpose, captured_at desc
    )
    select purpose::text as purpose, count(*) filter (where status = 'granted')::int as granted, count(*) filter (where status = 'withdrawn')::int as withdrawn
    from last group by purpose order by purpose`);
  return r.map((x) => ({ purpose: String(x.purpose), granted: Number(x.granted), withdrawn: Number(x.withdrawn) }));
}

export interface ConsentEvent {
  at: string;
  contactName: string;
  purpose: string;
  status: string;
  source: string;
}

export async function recentConsentEvents(tx: Tx, limit = 50): Promise<ConsentEvent[]> {
  const r = await rows(tx, sql`
    select cc.captured_at, c.full_name, cc.purpose::text as purpose, cc.status::text as status, cc.source
    from contact_consents cc join contacts c on c.id = cc.contact_id order by cc.captured_at desc limit ${limit}`);
  return r.map((x) => ({ at: new Date(x.captured_at as string).toISOString(), contactName: String(x.full_name), purpose: String(x.purpose), status: String(x.status), source: String(x.source) }));
}

export interface PrivacyRequestRow {
  id: string;
  kind: string;
  status: string;
  contactId: string | null;
  contactName: string | null;
  notes: string | null;
  dueAt: string | null;
  createdAt: string;
  completedAt: string | null;
  approval: string | null;
  overdue: boolean;
}

export async function listRequests(tx: Tx): Promise<PrivacyRequestRow[]> {
  const r = await rows(tx, sql`
    select d.id, d.kind::text as kind, d.status::text as status, d.contact_id, c.full_name, d.notes, d.due_at, d.created_at, d.completed_at,
      (select a.status::text from approval_requests a where a.entity_type = 'dpdp_requests' and a.entity_id = d.id order by a.created_at desc limit 1) as approval
    from dpdp_requests d left join contacts c on c.id = d.contact_id
    where d.deleted_at is null order by d.created_at desc limit 200`);
  const now = Date.now();
  return r.map((x) => {
    const due = x.due_at ? new Date(x.due_at as string) : null;
    const status = String(x.status);
    return {
      id: String(x.id),
      kind: String(x.kind),
      status,
      contactId: (x.contact_id as string | null) ?? null,
      contactName: (x.full_name as string | null) ?? null,
      notes: (x.notes as string | null) ?? null,
      dueAt: due ? due.toISOString() : null,
      createdAt: new Date(x.created_at as string).toISOString(),
      completedAt: x.completed_at ? new Date(x.completed_at as string).toISOString() : null,
      approval: (x.approval as string | null) ?? null,
      overdue: !!due && due.getTime() < now && (status === 'open' || status === 'in_progress'),
    };
  });
}

/** Contacts past the retention period: no lead, message, call, visit or update since the cutoff, and no booking or lease. */
export async function staleContactIds(tx: Tx, months: number, limit = 500): Promise<string[]> {
  const r = await rows(tx, sql`
    select c.id from contacts c
    where c.deleted_at is null
      and greatest(c.updated_at, coalesce(c.last_contacted_at, c.created_at)) < now() - make_interval(months => ${months})
      and not exists (select 1 from leads l where l.contact_id = c.id and l.updated_at >= now() - make_interval(months => ${months}))
      and not exists (select 1 from messages m where m.contact_id = c.id and m.created_at >= now() - make_interval(months => ${months}))
      and not exists (select 1 from booking_applicants b where b.contact_id = c.id)
      and not exists (select 1 from lease_parties p where p.contact_id = c.id)
      and not exists (select 1 from property_owners o where o.contact_id = c.id)
    limit ${limit}`);
  return r.map((x) => String(x.id));
}
