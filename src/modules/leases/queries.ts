// Lease reads. Every read runs inside withOrg (RLS) and respects the leases view scope.
import 'server-only';
import { and, asc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { contacts, depositLedgerEntries, leaseParties, leases, rentSchedules, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { maskPhone, scopeWhere } from '@/lib/rbac';
import { istToday } from '@/modules/visits/queries';
import { receiptNo, summarise, type DepositAccount, type DepositEvent } from '@/modules/deposits/service';
import { daysBetween, effectiveStatus, lockInEndsOn, noticeBy, type LeaseStatus, type RenewalStatus } from './service';
import type { LeaseDetail, LeaseParty, LeaseRow, LeaseStats, LedgerGroup, ScheduleRow } from './types';

export type LeaseFilter = 'all' | 'active' | 'renewals' | 'expired' | 'draft' | 'compliance';

type RawRow = {
  id: string;
  code: string;
  status: LeaseStatus;
  renewal_status: RenewalStatus;
  start_date: string;
  end_date: string;
  rent_paise_monthly: string | number;
  deposit_paise: string | number;
  place: string | null;
  micro_market: string | null;
  listing_code: string | null;
  licensee: string | null;
  licensor: string | null;
  agent_name: string | null;
  registration_status: LeaseRow['registrationStatus'];
  police_verification: LeaseRow['policeVerification'];
};

const placeSql = sql`coalesce(b.name || coalesce(', ' || nullif(concat_ws(' ', p.wing, p.unit_number), ''), ''), l.title, 'Property')`;

function filterSql(f: LeaseFilter, today: string): SQL | undefined {
  switch (f) {
    case 'active':
      return sql`ls.status in ('active','notice_period') and ls.end_date >= ${today}::date`;
    case 'renewals':
      return sql`ls.status in ('active','notice_period') and ls.renewal_status in ('due_90','due_60','due_30','in_negotiation')`;
    case 'expired':
      return sql`(ls.status in ('expired','terminated','renewed') or (ls.status in ('active','notice_period') and ls.end_date < ${today}::date))`;
    case 'draft':
      return sql`ls.status = 'draft'`;
    case 'compliance':
      return sql`ls.status in ('active','notice_period','draft') and (ls.registration_status in ('not_started','scheduled') or ls.police_verification in ('not_started','submitted'))`;
    default:
      return undefined;
  }
}

function toRow(r: RawRow, today: string): LeaseRow {
  return {
    id: r.id,
    code: r.code,
    status: effectiveStatus(r.status, r.end_date, today),
    renewalStatus: r.renewal_status,
    startDate: r.start_date,
    endDate: r.end_date,
    daysLeft: daysBetween(today, r.end_date),
    rentPaiseMonthly: Number(r.rent_paise_monthly),
    depositPaise: Number(r.deposit_paise),
    place: r.place ?? 'Property',
    microMarket: r.micro_market,
    listingCode: r.listing_code,
    licensee: r.licensee,
    licensor: r.licensor,
    agentName: r.agent_name,
    registrationStatus: r.registration_status,
    policeVerification: r.police_verification,
  };
}

function baseSelect(where: SQL) {
  return sql`
    select ls.id, ls.code, ls.status, ls.renewal_status, ls.start_date::text as start_date, ls.end_date::text as end_date,
      ls.rent_paise_monthly, ls.deposit_paise, ${placeSql} as place, mm.name as micro_market, l.code as listing_code,
      (select c.full_name from lease_parties lp join contacts c on c.id = lp.contact_id where lp.lease_id = ls.id and lp.role = 'licensee' and lp.deleted_at is null order by lp.is_primary desc, lp.created_at limit 1) as licensee,
      (select c.full_name from lease_parties lp join contacts c on c.id = lp.contact_id where lp.lease_id = ls.id and lp.role = 'licensor' and lp.deleted_at is null order by lp.is_primary desc, lp.created_at limit 1) as licensor,
      u.full_name as agent_name, ls.registration_status, ls.police_verification
    from leases ls
    join properties p on p.id = ls.property_id
    left join buildings b on b.id = p.building_id
    left join micro_markets mm on mm.id = p.micro_market_id
    left join listings l on l.id = ls.listing_id
    left join users u on u.id = ls.agent_user_id
    where ls.deleted_at is null and ${where}`;
}

export async function listLeases(session: Session, opts: { filter?: LeaseFilter; q?: string; limit?: number } = {}): Promise<LeaseRow[]> {
  const today = istToday();
  const scope = scopeWhere(session, 'leases', 'view', leases.agentUserId);
  const parts: SQL[] = [sql`true`];
  if (scope) parts.push(sql`ls.id in (select id from leases where ${scope} or created_by = ${session.userId})`);
  const f = filterSql(opts.filter ?? 'all', today);
  if (f) parts.push(f);
  const q = opts.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    parts.push(sql`(ls.code ilike ${like} or b.name ilike ${like} or l.code ilike ${like} or exists (
      select 1 from lease_parties lp join contacts c on c.id = lp.contact_id where lp.lease_id = ls.id and c.full_name ilike ${like}))`);
  }
  const order = opts.filter === 'renewals' || opts.filter === 'active' ? sql`ls.end_date asc` : sql`ls.created_at desc`;
  const limit = Math.min(opts.limit ?? 200, 500);
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = (await tx.execute<RawRow>(sql`${baseSelect(sql.join(parts, sql` and `))} order by ${order} limit ${limit}`)) as unknown as RawRow[];
    return rows.map((r) => toRow(r, today));
  });
}

export async function leaseStats(session: Session): Promise<LeaseStats> {
  const today = istToday();
  const scope = scopeWhere(session, 'leases', 'view', leases.agentUserId);
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [r] = (await tx.execute<{ active: number; due90: number; due30: number; reg: number; police: number; held: string | null }>(sql`
      select
        count(*) filter (where status in ('active','notice_period') and end_date >= ${today}::date)::int as active,
        count(*) filter (where status in ('active','notice_period') and renewal_status in ('due_90','due_60','due_30'))::int as due90,
        count(*) filter (where status in ('active','notice_period') and renewal_status = 'due_30')::int as due30,
        count(*) filter (where status in ('active','notice_period','draft') and registration_status in ('not_started','scheduled'))::int as reg,
        count(*) filter (where status in ('active','notice_period','draft') and police_verification in ('not_started','submitted'))::int as police,
        (select coalesce(sum(case when d.side = 'debit' then d.amount_paise else -d.amount_paise end), 0)
           from deposit_ledger_entries d where d.account = 'held_by_pranjal' and d.lease_id in (select id from leases where deleted_at is null ${scope ? sql`and ${scope}` : sql``})) as held
      from leases where deleted_at is null ${scope ? sql`and ${scope}` : sql``}`)) as unknown as { active: number; due90: number; due30: number; reg: number; police: number; held: string | null }[];
    return {
      active: r?.active ?? 0,
      due90: r?.due90 ?? 0,
      due30: r?.due30 ?? 0,
      registrationPending: r?.reg ?? 0,
      policePending: r?.police ?? 0,
      depositsHeldPaise: Number(r?.held ?? 0),
    };
  });
}

/** Can this session see this lease? Returns its id or null. */
export async function resolveLease(tx: Tx, session: Session, idOrCode: string): Promise<{ id: string; agentUserId: string | null; createdBy: string | null } | null> {
  const isId = /^[0-9a-f-]{36}$/i.test(idOrCode);
  const scope = scopeWhere(session, 'leases', 'view', leases.agentUserId);
  const [row] = await tx
    .select({ id: leases.id, agentUserId: leases.agentUserId, createdBy: leases.createdBy })
    .from(leases)
    .where(and(isId ? eq(leases.id, idOrCode) : eq(leases.code, idOrCode.toUpperCase()), isNull(leases.deletedAt), scope ? sql`(${scope} or ${leases.createdBy} = ${session.userId})` : undefined))
    .limit(1);
  return row ?? null;
}

export async function ledgerGroups(tx: Tx, leaseId: string): Promise<LedgerGroup[]> {
  const rows = await tx
    .select({
      g: depositLedgerEntries.entryGroupId, event: depositLedgerEntries.event, account: depositLedgerEntries.account, side: depositLedgerEntries.side,
      amount: depositLedgerEntries.amountPaise, at: depositLedgerEntries.occurredAt, ref: depositLedgerEntries.reference, note: depositLedgerEntries.note,
      proof: depositLedgerEntries.proofMediaId, by: users.fullName,
    })
    .from(depositLedgerEntries)
    .leftJoin(users, eq(users.id, depositLedgerEntries.createdBy))
    .where(eq(depositLedgerEntries.leaseId, leaseId))
    .orderBy(asc(depositLedgerEntries.occurredAt), asc(depositLedgerEntries.createdAt), asc(depositLedgerEntries.side));
  const map = new Map<string, LedgerGroup>();
  for (const r of rows) {
    let g = map.get(r.g);
    if (!g) {
      g = { entryGroupId: r.g, receiptNo: receiptNo(r.g), event: r.event as DepositEvent, amountPaise: 0, occurredAt: r.at.toISOString(), reference: r.ref, note: r.note, hasProof: !!r.proof, lines: [], byName: r.by };
      map.set(r.g, g);
    }
    g.lines.push({ account: r.account as DepositAccount, side: r.side, amountPaise: r.amount });
    if (r.side === 'debit') g.amountPaise += r.amount;
    if (r.proof) g.hasProof = true;
  }
  return [...map.values()];
}

export async function getLease(tx: Tx, session: Session, idOrCode: string): Promise<LeaseDetail | null> {
  const ok = await resolveLease(tx, session, idOrCode);
  if (!ok) return null;
  const today = istToday();
  const [raw] = (await tx.execute<RawRow>(sql`${baseSelect(sql`ls.id = ${ok.id}`)}`)) as unknown as RawRow[];
  if (!raw) return null;
  const [l] = await tx.select().from(leases).where(eq(leases.id, ok.id)).limit(1);
  if (!l) return null;
  const partyRows = await tx
    .select({ id: leaseParties.id, contactId: leaseParties.contactId, name: contacts.fullName, phone: contacts.primaryPhone, role: leaseParties.role, isPrimary: leaseParties.isPrimary })
    .from(leaseParties)
    .innerJoin(contacts, eq(contacts.id, leaseParties.contactId))
    .where(and(eq(leaseParties.leaseId, ok.id), isNull(leaseParties.deletedAt)))
    .orderBy(asc(leaseParties.role), sql`${leaseParties.isPrimary} desc`);
  const parties: LeaseParty[] = partyRows.map((p) => ({ id: p.id, contactId: p.contactId, name: p.name, phoneMasked: maskPhone(p.phone), role: p.role, isPrimary: p.isPrimary }));
  const sched = await tx.select().from(rentSchedules).where(and(eq(rentSchedules.leaseId, ok.id), isNull(rentSchedules.deletedAt))).orderBy(asc(rentSchedules.periodStart));
  const schedule: ScheduleRow[] = sched.map((s) => ({
    id: s.id,
    periodStart: s.periodStart,
    periodEnd: s.periodEnd,
    dueDate: s.dueDate,
    amountPaise: s.amountPaise,
    paidPaise: s.paidPaise,
    status: s.status === 'upcoming' && daysBetween(s.dueDate, today) > 0 ? 'overdue' : s.status === 'upcoming' && s.dueDate === today ? 'due' : s.status,
  }));
  const ledger = await ledgerGroups(tx, ok.id);
  const entries = ledger.flatMap((g) => g.lines);
  const links = await tx
    .select({ id: leases.id, code: leases.code, status: leases.status, from: leases.renewedFromLeaseId })
    .from(leases)
    .where(and(isNull(leases.deletedAt), sql`(${leases.id} = ${l.renewedFromLeaseId ?? '00000000-0000-0000-0000-000000000000'} or ${leases.renewedFromLeaseId} = ${l.id})`));
  const from = links.find((x) => x.id === l.renewedFromLeaseId);
  const to = links.find((x) => x.from === l.id);
  return {
    ...toRow(raw, today),
    propertyId: l.propertyId,
    listingId: l.listingId,
    agentUserId: l.agentUserId,
    agreementType: l.agreementType,
    lockInMonths: l.lockInMonths,
    lockInEndsOn: lockInEndsOn(l.startDate, l.lockInMonths),
    noticePeriodDays: l.noticePeriodDays,
    noticeBy: noticeBy(l.endDate, l.noticePeriodDays),
    escalationPercent: l.escalationPercent,
    escalationEveryMonths: l.escalationEveryMonths,
    maintenanceBy: l.maintenanceBy,
    rentDueDay: l.rentDueDay,
    registrationNumber: l.registrationNumber,
    registeredAt: l.registeredAt?.toISOString() ?? null,
    policeVerificationRef: l.policeVerificationRef,
    brokeragePaise: l.brokeragePaise,
    notes: l.notes,
    renewedFrom: from ? { id: from.id, code: from.code } : null,
    renewedTo: to ? { id: to.id, code: to.code, status: to.status } : null,
    parties,
    schedule,
    ledger,
    deposit: summarise(entries, l.depositPaise),
  };
}

/** Contacts to pick as parties: owners of the property first, then name search. */
export async function partyOptions(tx: Tx, q: string, propertyId?: string): Promise<{ id: string; name: string; phoneMasked: string | null; isOwner: boolean }[]> {
  const like = `%${q.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const rows = (await tx.execute<{ id: string; full_name: string; primary_phone: string | null; is_owner: boolean }>(sql`
    select c.id, c.full_name, c.primary_phone,
      ${propertyId ? sql`exists (select 1 from property_owners po where po.contact_id = c.id and po.property_id = ${propertyId} and po.deleted_at is null)` : sql`false`} as is_owner
    from contacts c
    where c.deleted_at is null and (${q.trim() ? sql`(c.full_name ilike ${like} or c.phone_normalized like ${`%${q.replace(/\D/g, '') || '~'}%`})` : sql`true`})
    order by is_owner desc, c.full_name limit 12`)) as unknown as { id: string; full_name: string; primary_phone: string | null; is_owner: boolean }[];
  return rows.map((r) => ({ id: r.id, name: r.full_name, phoneMasked: maskPhone(r.primary_phone), isOwner: r.is_owner }));
}

/** Rental and lease listings to start a lease from. */
export async function listingOptions(tx: Tx, q: string): Promise<{ id: string; code: string; title: string; propertyId: string; rentPaise: number | null; depositPaise: number | null }[]> {
  const like = `%${q.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const rows = (await tx.execute<{ id: string; code: string; title: string; property_id: string; rent: string | null; deposit: string | null }>(sql`
    select l.id, l.code, l.title, l.property_id, l.rent_paise_monthly as rent, l.deposit_paise as deposit
    from listings l
    where l.deleted_at is null and l.listing_type in ('rent','lease') and l.status not in ('draft','expired')
      and (${q.trim() ? sql`(l.code ilike ${like} or l.title ilike ${like})` : sql`true`})
    order by l.updated_at desc limit 12`)) as unknown as { id: string; code: string; title: string; property_id: string; rent: string | null; deposit: string | null }[];
  return rows.map((r) => ({ id: r.id, code: r.code, title: r.title, propertyId: r.property_id, rentPaise: r.rent == null ? null : Number(r.rent), depositPaise: r.deposit == null ? null : Number(r.deposit) }));
}

export async function leaseIdsForContacts(tx: Tx, contactIds: string[]): Promise<string[]> {
  if (!contactIds.length) return [];
  const rows = await tx.select({ id: leaseParties.leaseId }).from(leaseParties).where(inArray(leaseParties.contactId, contactIds));
  return rows.map((r) => r.id);
}

export interface LeaseActivity {
  id: string;
  type: string;
  title: string;
  body: string | null;
  occurredAt: string;
  actorName: string | null;
}

export async function leaseActivities(tx: Tx, leaseId: string, limit = 50): Promise<LeaseActivity[]> {
  const rows = (await tx.execute<{ id: string; type: string; title: string; body: string | null; occurred_at: string; actor: string | null }>(sql`
    select a.id, a.type::text as type, a.title, a.body, a.occurred_at, u.full_name as actor
    from activities a left join users u on u.id = a.actor_user_id
    where a.subject_type = 'lease' and a.subject_id = ${leaseId} and a.deleted_at is null
    order by a.occurred_at desc limit ${limit}`)) as unknown as { id: string; type: string; title: string; body: string | null; occurred_at: string | Date; actor: string | null }[];
  return rows.map((r) => ({ id: r.id, type: r.type, title: r.title, body: r.body, occurredAt: new Date(r.occurred_at).toISOString(), actorName: r.actor }));
}
