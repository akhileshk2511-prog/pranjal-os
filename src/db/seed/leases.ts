// M9 seed: 40 fake leases on rental and lease listings, with tenants (fake numbers +91 90000 9XXXX, example.com
// emails), the property owner as licensor, rent schedules, deposit ledgers and renewal stages relative to today.
// Spread: 3 drafts, 5 ended (2 refunded in full, 1 with a deduction, 2 refund due), the rest running with end dates
// from 10 days to 10 months out so the renewal board has cards in every column.
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { formatDate } from '@/lib/format';
import { postings } from '@/modules/deposits/service';
import { addDays, addMonths, buildRentSchedule, daysBetween, leaseCode, renewalStageFor, roundRupee } from '@/modules/leases/service';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { activities, contacts, depositLedgerEntries, leaseParties, leases, listings, propertyOwners, rentSchedules } = schema;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Karan', 'Ishita', 'Rohan', 'Meera', 'Aditya', 'Sana', 'Vikram', 'Pooja', 'Nikhil', 'Tanvi', 'Arjun', 'Kavya', 'Siddharth', 'Riya', 'Farhan', 'Ananya', 'Dev', 'Nisha', 'Kabir', 'Aisha'];
const LAST = ['Sampletenant', 'Demotenant', 'Testtenant', 'Fakeresident'];

function istDate(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

function noonIst(date: string): Date {
  return new Date(`${date}T06:30:00.000Z`);
}

export async function seedLeases(db: SeedDb, core: CoreSeedResult, now = new Date()) {
  const orgId = core.orgId;
  const rand = rng(9090);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)]!;
  const today = istDate(now);
  const agents = ['asha', 'ravi', 'neha'].map((k) => core.userIds[k]).filter((x): x is string => !!x);
  const accounts = core.userIds.accounts ?? null;

  const pool = await db
    .select({ id: listings.id, propertyId: listings.propertyId, rent: listings.rentPaiseMonthly, deposit: listings.depositPaise, type: listings.listingType })
    .from(listings)
    .where(and(eq(listings.organisationId, orgId), isNull(listings.deletedAt), inArray(listings.listingType, ['rent', 'lease']), sql`${listings.rentPaiseMonthly} is not null`))
    .orderBy(listings.code);
  if (!pool.length) return { leases: 0 };
  const owners = await db
    .select({ propertyId: propertyOwners.propertyId, contactId: propertyOwners.contactId, isPrimary: propertyOwners.isPrimary })
    .from(propertyOwners)
    .where(and(eq(propertyOwners.organisationId, orgId), isNull(propertyOwners.deletedAt)));
  const ownerOf = new Map<string, string>();
  for (const o of owners) if (!ownerOf.has(o.propertyId) || o.isPrimary) ownerOf.set(o.propertyId, o.contactId);
  const usable = pool.filter((l) => ownerOf.has(l.propertyId));
  // One lease per property; take rented ones first, then the rest.
  const seen = new Set<string>();
  const chosen = usable.filter((l) => (seen.has(l.propertyId) ? false : (seen.add(l.propertyId), true))).slice(0, 40);
  const N = chosen.length;

  // Tenants.
  const tenantRows = await db
    .insert(contacts)
    .values(
      chosen.map((_, i) => {
        const first = FIRST[i % FIRST.length]!;
        const last = LAST[i % LAST.length]!;
        const digits = `900009${String(i + 1).padStart(4, '0')}`;
        return {
          organisationId: orgId,
          firstName: first,
          lastName: last,
          fullName: `${first} ${last}`,
          primaryPhone: `+91${digits}`,
          phoneNormalized: digits,
          whatsappPhone: `+91${digits}`,
          primaryEmail: `${first.toLowerCase()}.${last.toLowerCase()}${i + 1}@example.com`,
          roles: ['tenant' as const],
          city: 'Mumbai',
          ownerUserId: agents[i % agents.length] ?? null,
        };
      }),
    )
    .returning({ id: contacts.id, name: contacts.fullName });

  let count = 0;
  for (let i = 0; i < N; i++) {
    const l = chosen[i]!;
    const tenant = tenantRows[i]!;
    const agent = agents[i % agents.length] ?? null;
    const rent = roundRupee(l.rent ?? 5_000_000);
    const deposit = roundRupee(l.deposit ?? rent * (l.type === 'lease' ? 6 : 3));
    const months = l.type === 'lease' ? 36 : 11;
    const esc = l.type === 'lease' ? 5 : rand() < 0.5 ? 5 : null;
    const every = esc ? (l.type === 'lease' ? 12 : 11) : null;

    // Shape of this lease.
    let kind: 'draft' | 'ended_refunded' | 'ended_deduction' | 'ended_due' | 'running';
    let endOffset: number;
    if (i < 3) {
      kind = 'draft';
      endOffset = 0;
    } else if (i < 5) {
      kind = 'ended_refunded';
      endOffset = -40 - i * 7;
    } else if (i < 6) {
      kind = 'ended_deduction';
      endOffset = -25;
    } else if (i < 8) {
      kind = 'ended_due';
      endOffset = -5 - i;
    } else {
      kind = 'running';
      // 32 running leases: spread end dates 10 to 300 days out, denser inside 90 days.
      const k = i - 8;
      endOffset = k < 18 ? 10 + k * 5 : 100 + (k - 18) * 14;
    }
    let startDate: string;
    let endDate: string;
    if (kind === 'draft') {
      startDate = addDays(today, 7 + i * 5);
      endDate = addDays(addMonths(startDate, months), -1);
    } else {
      endDate = addDays(today, endOffset);
      startDate = addMonths(addDays(endDate, 1), -months);
    }
    const running = kind === 'running';
    const status = kind === 'draft' ? 'draft' : running ? (endOffset < 25 && i % 5 === 0 ? 'notice_period' : 'active') : i === 5 ? 'terminated' : 'expired';
    let renewalStatus: 'not_due' | 'due_90' | 'due_60' | 'due_30' | 'in_negotiation' | 'renewed' | 'not_renewing' = running ? renewalStageFor(endDate, today) : kind === 'draft' ? 'not_due' : 'not_renewing';
    if (running && renewalStatus !== 'not_due' && i % 4 === 1) renewalStatus = 'in_negotiation';
    if (status === 'notice_period') renewalStatus = 'not_renewing';
    const registered = kind !== 'draft' && i % 6 !== 2;
    const police = kind === 'draft' ? 'not_started' : i % 7 === 3 ? 'submitted' : i % 9 === 4 ? 'not_started' : 'verified';
    const created = noonIst(addDays(startDate, -10));

    const [row] = await db
      .insert(leases)
      .values({
        organisationId: orgId,
        createdAt: created,
        createdBy: agent,
        code: leaseCode(1001 + i),
        propertyId: l.propertyId,
        listingId: l.id,
        agentUserId: agent,
        agreementType: l.type === 'lease' ? 'commercial_lease' : 'leave_and_licence',
        status,
        startDate,
        endDate,
        lockInMonths: l.type === 'lease' ? 12 : 6,
        noticePeriodDays: l.type === 'lease' ? 90 : 30,
        rentPaiseMonthly: rent,
        escalationPercent: esc,
        escalationEveryMonths: every,
        depositPaise: deposit,
        maintenanceBy: i % 3 === 0 ? 'tenant' : 'owner',
        rentDueDay: pick([1, 5, 7, 10]),
        registrationStatus: kind === 'draft' ? 'not_started' : registered ? 'registered' : i % 2 ? 'scheduled' : 'not_started',
        registrationNumber: registered ? `ADR-${String(10000 + i * 37).padStart(5, '0')}-${startDate.slice(0, 4)}` : null,
        registeredAt: registered ? noonIst(addDays(startDate, -3)) : null,
        policeVerification: police,
        policeVerificationRef: police === 'not_started' ? null : `PV-DEMO-${4000 + i}`,
        renewalStatus,
        brokeragePaise: kind === 'draft' ? null : rent,
        notes: null,
      })
      .returning({ id: leases.id });
    const leaseId = row!.id;
    count++;
    await db.insert(leaseParties).values([
      { organisationId: orgId, leaseId, contactId: ownerOf.get(l.propertyId)!, role: 'licensor', isPrimary: true },
      { organisationId: orgId, leaseId, contactId: tenant.id, role: 'licensee', isPrimary: true },
    ]);

    // Rent schedule: past periods paid, a few recent ones overdue.
    const sched = buildRentSchedule({ startDate, endDate, rentPaiseMonthly: rent, escalationPercent: esc, escalationEveryMonths: every, rentDueDay: 5 });
    if (sched.length) {
      await db.insert(rentSchedules).values(
        sched.map((s) => {
          const past = daysBetween(s.dueDate, today) >= 0;
          const overdue = past && running && i % 6 === 0 && daysBetween(s.dueDate, today) < 35;
          return {
            organisationId: orgId,
            leaseId,
            ...s,
            paidPaise: past && !overdue ? s.amountPaise : 0,
            status: past ? (overdue ? ('overdue' as const) : ('paid' as const)) : ('upcoming' as const),
          };
        }),
      );
    }

    // Deposit ledger.
    if (kind !== 'draft') {
      const holder = i % 3 === 2 ? ('held_by_landlord' as const) : ('held_by_pranjal' as const);
      const events: { event: 'received' | 'transferred_to_landlord' | 'deduction' | 'refund'; amount: number; on: string; holder: 'held_by_pranjal' | 'held_by_landlord'; ref: string | null; note: string | null }[] = [];
      const shortPaid = running && i % 10 === 7;
      events.push({ event: 'received', amount: shortPaid ? deposit / 2 : deposit, on: addDays(startDate, -2), holder, ref: `UTR DEMO${100000 + i}`, note: null });
      if (holder === 'held_by_pranjal' && i % 4 === 0) events.push({ event: 'transferred_to_landlord', amount: shortPaid ? deposit / 2 : deposit, on: addDays(startDate, 3), holder, ref: `UTR DEMO${200000 + i}`, note: 'Passed to the landlord after registration' });
      const heldAt = holder === 'held_by_pranjal' && i % 4 === 0 ? 'held_by_landlord' : holder;
      if (kind === 'ended_refunded') events.push({ event: 'refund', amount: deposit, on: addDays(endDate, 7), holder: heldAt, ref: `UTR DEMO${300000 + i}`, note: 'Full refund after move-out inspection' });
      if (kind === 'ended_deduction') {
        const ded = roundRupee(Math.min(deposit / 10, 2_500_000));
        events.push({ event: 'deduction', amount: ded, on: addDays(endDate, 5), holder: heldAt, ref: null, note: 'Repainting one bedroom, agreed at move-out' });
        events.push({ event: 'refund', amount: deposit - ded, on: addDays(endDate, 8), holder: heldAt, ref: `UTR DEMO${400000 + i}`, note: 'Balance refunded' });
      }
      for (const e of events) {
        const group = crypto.randomUUID();
        await db.insert(depositLedgerEntries).values(
          postings(e.event, e.amount, e.holder).map((p) => ({
            organisationId: orgId,
            createdBy: accounts,
            leaseId,
            entryGroupId: group,
            event: e.event,
            account: p.account,
            side: p.side,
            amountPaise: p.amountPaise,
            occurredAt: noonIst(e.on),
            reference: e.ref,
            note: e.note,
          })),
        );
      }
    }
    await db.insert(activities).values({
      organisationId: orgId,
      type: 'lease_event',
      subjectType: 'lease',
      subjectId: leaseId,
      listingId: l.id,
      actorUserId: agent,
      createdBy: agent,
      title: `Lease ${leaseCode(1001 + i)} created`,
      body: `${tenant.name}, ${formatDate(startDate)} to ${formatDate(endDate)}`,
      meta: { seed: true },
      occurredAt: created,
    });
  }
  return { leases: count, tenants: tenantRows.length };
}
