'use server';
// Lease actions: create (with parties and rent schedule), compliance (registration, police verification), status,
// renewal status, renewal draft, rent received.
import { and, eq, isNull, sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { contacts, leaseParties, leases, listings, properties, rentSchedules } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import type { Session } from '@/lib/auth/types';
import { can, scopeFor } from '@/lib/rbac';
import { formatINR, formatDate } from '@/lib/format';
import { recordActivity } from '@/modules/timeline/write';
import { getLease, listingOptions, partyOptions } from './queries';
import { complianceInput, createLeaseInput, createRenewalInput, leaseStatusInput, rentPaidInput, renewalStatusInput } from './schema';
import { buildRentSchedule, leaseCode, renewalDraft, type RenewalDraft } from './service';
import type { LeaseDetail } from './types';
import { POLICE_LABEL, REGISTRATION_LABEL } from './types';

// ---------- reads for client components ----------

export async function fetchPartyOptions(q: string, propertyId?: string) {
  const s = await requireSession();
  if (!can(s, 'leases', 'create') || typeof q !== 'string' || q.length > 80) return [];
  return withOrg({ orgId: s.orgId, userId: s.userId }, (tx) => partyOptions(tx, q, propertyId && /^[0-9a-f-]{36}$/i.test(propertyId) ? propertyId : undefined));
}

export async function fetchListingOptions(q: string) {
  const s = await requireSession();
  if (!can(s, 'leases', 'create') || typeof q !== 'string' || q.length > 80) return [];
  return withOrg({ orgId: s.orgId, userId: s.userId }, (tx) => listingOptions(tx, q));
}

export async function fetchLease(id: string): Promise<LeaseDetail | null> {
  const s = await requireSession();
  if (!can(s, 'leases', 'view') || typeof id !== 'string' || id.length > 64) return null;
  return withOrg({ orgId: s.orgId, userId: s.userId }, (tx) => getLease(tx, s, id));
}

// ---------- helpers ----------

type LeaseRecord = typeof leases.$inferSelect;

async function lockLease(tx: Tx, session: Session, id: string): Promise<LeaseRecord> {
  const [l] = await tx.select().from(leases).where(and(eq(leases.id, id), isNull(leases.deletedAt))).for('update').limit(1);
  if (!l) throw new ActionError('Lease not found');
  if (scopeFor(session, 'leases', 'edit') === 'own' && l.agentUserId !== session.userId && l.createdBy !== session.userId) {
    throw new ActionError('This lease belongs to another agent');
  }
  return l;
}

async function nextCode(tx: Tx, orgId: string): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`lease_code:${orgId}`}))`);
  const [r] = (await tx.execute<{ n: number }>(sql`
    select coalesce(max(nullif(regexp_replace(code, '\\D', '', 'g'), '')::int), 1000) + 1 as n from leases where organisation_id = ${orgId}`)) as unknown as { n: number }[];
  return leaseCode(r?.n ?? 1001);
}

async function writeSchedule(tx: Tx, orgId: string, actor: string | null, l: Pick<LeaseRecord, 'id' | 'startDate' | 'endDate' | 'rentPaiseMonthly' | 'escalationPercent' | 'escalationEveryMonths' | 'rentDueDay'>) {
  const rows = buildRentSchedule(l);
  if (!rows.length) return 0;
  await tx.insert(rentSchedules).values(rows.map((r) => ({ organisationId: orgId, createdBy: actor, leaseId: l.id, ...r })));
  return rows.length;
}

function leaseActivity(tx: Tx, s: Session, l: { id: string; listingId: string | null }, title: string, body?: string | null, meta?: Record<string, unknown>) {
  return recordActivity(tx, { orgId: s.orgId, type: 'lease_event', subjectType: 'lease', subjectId: l.id, listingId: l.listingId, actorUserId: s.userId, title, body: body ?? null, meta: meta ?? {}, refTable: 'leases', refId: l.id });
}

// ---------- create ----------

export const createLease = action(
  { module: 'leases', perm: 'create', input: createLeaseInput, audit: { action: 'create', entityType: 'leases' }, tags: ['leases'] },
  async ({ tx, session, input, scope, setAudit }) => {
    let propertyId = input.propertyId ?? null;
    const listingId = input.listingId ?? null;
    if (listingId) {
      const [l] = await tx.select({ propertyId: listings.propertyId }).from(listings).where(and(eq(listings.id, listingId), isNull(listings.deletedAt))).limit(1);
      if (!l) throw new ActionError('Listing not found', { listingId: ['Not found'] });
      propertyId = l.propertyId;
    }
    const [p] = await tx.select({ id: properties.id }).from(properties).where(and(eq(properties.id, propertyId!), isNull(properties.deletedAt))).limit(1);
    if (!p) throw new ActionError('Property not found', { propertyId: ['Not found'] });
    const partyIds = [input.licensorContactId, ...input.licenseeContactIds];
    if (input.licenseeContactIds.includes(input.licensorContactId)) throw new ActionError('The landlord and tenant must be different people', { licenseeContactIds: ['Same as the landlord'] });
    const found = await tx.select({ id: contacts.id }).from(contacts).where(and(sql`${contacts.id} = any(${`{${partyIds.join(',')}}`}::uuid[])`, isNull(contacts.deletedAt)));
    if (found.length !== new Set(partyIds).size) throw new ActionError('A contact was not found');
    if ((input.escalationPercent ?? 0) > 0 && !input.escalationEveryMonths) throw new ActionError('Say how often the rent goes up', { escalationEveryMonths: ['Required with an escalation'] });
    const agentUserId = scope === 'own' ? session.userId : (input.agentUserId ?? session.userId);
    const code = await nextCode(tx, session.orgId);
    const [row] = await tx
      .insert(leases)
      .values({
        organisationId: session.orgId,
        createdBy: session.userId,
        code,
        propertyId: p.id,
        listingId,
        agentUserId,
        agreementType: input.agreementType,
        status: input.activate ? 'active' : 'draft',
        startDate: input.startDate,
        endDate: input.endDate,
        lockInMonths: input.lockInMonths ?? null,
        noticePeriodDays: input.noticePeriodDays,
        rentPaiseMonthly: input.rentPaiseMonthly,
        escalationPercent: input.escalationPercent ?? null,
        escalationEveryMonths: input.escalationPercent ? (input.escalationEveryMonths ?? null) : null,
        depositPaise: input.depositPaise,
        maintenanceBy: input.maintenanceBy,
        rentDueDay: input.rentDueDay,
        brokeragePaise: input.brokeragePaise ?? null,
        notes: input.notes ?? null,
      })
      .returning();
    const l = row!;
    await tx.insert(leaseParties).values([
      { organisationId: session.orgId, createdBy: session.userId, leaseId: l.id, contactId: input.licensorContactId, role: 'licensor' as const, isPrimary: true },
      ...input.licenseeContactIds.map((c, i) => ({ organisationId: session.orgId, createdBy: session.userId, leaseId: l.id, contactId: c, role: 'licensee' as const, isPrimary: i === 0 })),
    ]);
    await tx.execute(sql`update contacts set roles = array(select distinct unnest(roles || array['landlord']::contact_role[])) where id = ${input.licensorContactId}`);
    await tx.execute(sql`update contacts set roles = array(select distinct unnest(roles || array['tenant']::contact_role[])) where id = any(${`{${input.licenseeContactIds.join(',')}}`}::uuid[])`);
    const months = await writeSchedule(tx, session.orgId, session.userId, l);
    await leaseActivity(tx, session, l, `Lease ${code} created`, `${formatDate(l.startDate)} to ${formatDate(l.endDate)}, rent ${formatINR(l.rentPaiseMonthly)} a month, deposit ${formatINR(l.depositPaise)}`, { months });
    setAudit({ entityId: l.id, summary: `Created lease ${code}` });
    return { id: l.id, code };
  },
);

// ---------- compliance ----------

export const updateCompliance = action(
  { module: 'leases', perm: 'edit', input: complianceInput, audit: { action: 'update', entityType: 'leases' }, tags: ['leases'] },
  async ({ tx, session, input, setAudit }) => {
    const l = await lockLease(tx, session, input.id);
    if (input.registrationStatus === 'registered' && !input.registrationNumber) throw new ActionError('Add the registration (document) number', { registrationNumber: ['Required once registered'] });
    if (input.policeVerification === 'submitted' || input.policeVerification === 'verified') {
      if (!input.policeVerificationRef) throw new ActionError('Add the police verification reference', { policeVerificationRef: ['Required once submitted'] });
    }
    await tx
      .update(leases)
      .set({
        registrationStatus: input.registrationStatus,
        registrationNumber: input.registrationNumber || null,
        registeredAt: input.registrationStatus === 'registered' ? (l.registeredAt ?? new Date()) : null,
        policeVerification: input.policeVerification,
        policeVerificationRef: input.policeVerificationRef || null,
        updatedBy: session.userId,
      })
      .where(eq(leases.id, l.id));
    const changes: string[] = [];
    if (l.registrationStatus !== input.registrationStatus) changes.push(`Registration: ${REGISTRATION_LABEL[input.registrationStatus]}`);
    if (l.policeVerification !== input.policeVerification) changes.push(`Police verification: ${POLICE_LABEL[input.policeVerification]}`);
    if (changes.length) await leaseActivity(tx, session, l, changes.join('. '));
    setAudit({
      entityId: l.id,
      summary: `Compliance updated on ${l.code}`,
      changes: {
        registrationStatus: { from: l.registrationStatus, to: input.registrationStatus },
        policeVerification: { from: l.policeVerification, to: input.policeVerification },
      },
    });
    return { id: l.id };
  },
);

// ---------- status ----------

const STATUS_MOVES: Record<string, string[]> = {
  draft: ['active', 'terminated'],
  active: ['notice_period', 'terminated'],
  notice_period: ['active', 'terminated'],
};

export const setLeaseStatus = action(
  { module: 'leases', perm: 'edit', input: leaseStatusInput, audit: { action: 'update', entityType: 'leases' }, tags: ['leases'] },
  async ({ tx, session, input, setAudit }) => {
    const l = await lockLease(tx, session, input.id);
    if (!(STATUS_MOVES[l.status] ?? []).includes(input.status)) throw new ActionError(`A ${l.status.replace('_', ' ')} lease cannot move to ${input.status.replace('_', ' ')}`);
    await tx.update(leases).set({ status: input.status, updatedBy: session.userId }).where(eq(leases.id, l.id));
    // Activating a renewal closes out the lease it renews.
    if (l.status === 'draft' && input.status === 'active' && l.renewedFromLeaseId) {
      await tx.update(leases).set({ status: 'renewed', renewalStatus: 'renewed', updatedBy: session.userId }).where(eq(leases.id, l.renewedFromLeaseId));
      const [prev] = await tx.select({ id: leases.id, code: leases.code, listingId: leases.listingId }).from(leases).where(eq(leases.id, l.renewedFromLeaseId)).limit(1);
      if (prev) await leaseActivity(tx, session, prev, `Renewed as ${l.code}`, null, { renewalId: l.id });
    }
    const title = input.status === 'active' ? (l.status === 'draft' ? 'Lease activated' : 'Notice withdrawn') : input.status === 'notice_period' ? 'Notice served' : 'Lease terminated';
    await leaseActivity(tx, session, l, title, input.reason ?? null, { from: l.status, to: input.status });
    setAudit({ entityId: l.id, summary: `${l.code}: ${title}`, changes: { status: { from: l.status, to: input.status } } });
    return { id: l.id, status: input.status };
  },
);

export const setRenewalStatus = action(
  { module: 'leases', perm: 'edit', input: renewalStatusInput, audit: { action: 'update', entityType: 'leases' }, tags: ['leases'] },
  async ({ tx, session, input, setAudit }) => {
    const l = await lockLease(tx, session, input.id);
    if (l.status !== 'active' && l.status !== 'notice_period') throw new ActionError('Only a running lease can be renewed');
    await tx.update(leases).set({ renewalStatus: input.renewalStatus, updatedBy: session.userId }).where(eq(leases.id, l.id));
    await leaseActivity(tx, session, l, input.renewalStatus === 'in_negotiation' ? 'Renewal talks started' : 'Marked as not renewing', input.note ?? null);
    setAudit({ entityId: l.id, summary: `${l.code}: renewal ${input.renewalStatus.replace('_', ' ')}`, changes: { renewalStatus: { from: l.renewalStatus, to: input.renewalStatus } } });
    return { id: l.id };
  },
);

// ---------- renewal draft ----------

export async function previewRenewal(id: string, months?: number, increasePercent?: number): Promise<RenewalDraft | null> {
  const s = await requireSession();
  if (!can(s, 'leases', 'view') || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const m = typeof months === 'number' && months >= 1 && months <= 60 ? Math.round(months) : undefined;
  const pct = typeof increasePercent === 'number' && increasePercent >= 0 && increasePercent <= 50 ? increasePercent : undefined;
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const l = await getLease(tx, s, id);
    return l ? renewalDraft(l, { months: m, increasePercent: pct }) : null;
  });
}

export const createRenewal = action(
  { module: 'leases', perm: 'create', input: createRenewalInput, audit: { action: 'create', entityType: 'leases' }, tags: ['leases'] },
  async ({ tx, session, input, setAudit }) => {
    const cur = await lockLease(tx, session, input.id);
    if (cur.status !== 'active' && cur.status !== 'notice_period' && cur.status !== 'expired') throw new ActionError('Only a running or just-ended lease can be renewed');
    const [existing] = await tx.select({ code: leases.code }).from(leases).where(and(eq(leases.renewedFromLeaseId, cur.id), isNull(leases.deletedAt))).limit(1);
    if (existing) throw new ActionError(`A renewal already exists: ${existing.code}`);
    const d = renewalDraft(cur, { months: input.months, increasePercent: input.increasePercent ?? undefined });
    const code = await nextCode(tx, session.orgId);
    const [row] = await tx
      .insert(leases)
      .values({
        organisationId: session.orgId,
        createdBy: session.userId,
        code,
        propertyId: cur.propertyId,
        listingId: cur.listingId,
        agentUserId: cur.agentUserId ?? session.userId,
        agreementType: cur.agreementType,
        status: 'draft',
        startDate: d.startDate,
        endDate: d.endDate,
        lockInMonths: cur.lockInMonths,
        noticePeriodDays: cur.noticePeriodDays,
        rentPaiseMonthly: input.rentPaiseMonthly ?? d.rentPaiseMonthly,
        escalationPercent: cur.escalationPercent,
        escalationEveryMonths: cur.escalationEveryMonths,
        depositPaise: input.depositPaise ?? d.depositPaise,
        maintenanceBy: cur.maintenanceBy,
        rentDueDay: cur.rentDueDay,
        renewedFromLeaseId: cur.id,
        notes: `Renewal of ${cur.code}.`,
      })
      .returning();
    const l = row!;
    await tx.execute(sql`
      insert into lease_parties (organisation_id, created_by, lease_id, contact_id, role, is_primary)
      select organisation_id, ${session.userId}, ${l.id}, contact_id, role, is_primary from lease_parties where lease_id = ${cur.id} and deleted_at is null`);
    await writeSchedule(tx, session.orgId, session.userId, l);
    if (cur.renewalStatus !== 'in_negotiation') await tx.update(leases).set({ renewalStatus: 'in_negotiation', updatedBy: session.userId }).where(eq(leases.id, cur.id));
    await leaseActivity(tx, session, cur, `Renewal draft ${code} created`, `${formatDate(l.startDate)} to ${formatDate(l.endDate)} at ${formatINR(l.rentPaiseMonthly)} a month (${d.increasePercent}% up)`, { renewalId: l.id });
    await leaseActivity(tx, session, l, `Drafted as the renewal of ${cur.code}`, null, { renewedFrom: cur.id });
    setAudit({ entityId: l.id, summary: `Renewal ${code} drafted from ${cur.code}` });
    return { id: l.id, code };
  },
);

// ---------- rent ----------

export const recordRentPaid = action(
  { module: 'leases', perm: 'edit', input: rentPaidInput, audit: { action: 'update', entityType: 'rent_schedules' }, tags: ['leases'] },
  async ({ tx, session, input, setAudit }) => {
    const [s] = await tx.select().from(rentSchedules).where(and(eq(rentSchedules.id, input.scheduleId), isNull(rentSchedules.deletedAt))).for('update').limit(1);
    if (!s) throw new ActionError('Rent period not found');
    const l = await lockLease(tx, session, s.leaseId);
    const paid = Math.min(s.paidPaise + input.amountPaise, s.amountPaise);
    const status = paid >= s.amountPaise ? 'paid' : 'partial';
    await tx.update(rentSchedules).set({ paidPaise: paid, status, updatedBy: session.userId }).where(eq(rentSchedules.id, s.id));
    await leaseActivity(tx, session, l, `Rent received for ${formatDate(s.periodStart)}`, `${formatINR(input.amountPaise)}${status === 'partial' ? `, ${formatINR(s.amountPaise - paid)} still due` : ''}`, { scheduleId: s.id });
    setAudit({ entityId: s.id, summary: `${l.code}: rent ${formatINR(input.amountPaise)} received`, changes: { paidPaise: { from: s.paidPaise, to: paid } } });
    return { id: s.id, status, paidPaise: paid };
  },
);
