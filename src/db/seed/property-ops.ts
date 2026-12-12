// M9 lane B seed: key register, move-in and move-out inspections, maintenance requests. All fake demo data.
// Vendors use fake numbers +91 90000 8XXXX and example.com emails. Runs after the lease seed so it can link leases;
// with no leases it still seeds keys and requests on rental properties.
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { buildChecklist, defaultRooms, DEFAULT_METERS, type ChecklistItem } from '@/modules/inspections/service';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { contacts, inspections, keyMovements, leases, listings, maintenanceRequests, properties, propertyKeys } = schema;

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

const VENDORS = [
  { name: 'Demo Plumbing Works', person: 'Ramesh Sampleplumber', cat: 'plumbing' },
  { name: 'Sample Electricals', person: 'Suresh Demoelectric', cat: 'electrical' },
  { name: 'Test Appliance Care', person: 'Anil Testrepair', cat: 'appliance' },
  { name: 'Example Carpentry', person: 'Joseph Samplecarpenter', cat: 'carpentry' },
  { name: 'Demo Pest Control', person: 'Imran Demopest', cat: 'pest' },
] as const;

const ISSUES: { title: string; cat: string; prio: 'low' | 'normal' | 'high' | 'urgent'; est: number | null }[] = [
  { title: 'Kitchen tap leaking', cat: 'plumbing', prio: 'normal', est: 1_200_00 },
  { title: 'Bathroom geyser not heating', cat: 'appliance', prio: 'high', est: 3_500_00 },
  { title: 'Bedroom AC making noise', cat: 'appliance', prio: 'normal', est: 2_800_00 },
  { title: 'Water seepage on living room wall', cat: 'painting', prio: 'high', est: 18_000_00 },
  { title: 'Main door lock jammed', cat: 'carpentry', prio: 'urgent', est: 900_00 },
  { title: 'Power trips when the oven is on', cat: 'electrical', prio: 'urgent', est: 2_200_00 },
  { title: 'Cockroaches in the kitchen', cat: 'pest', prio: 'normal', est: 1_500_00 },
  { title: 'Wardrobe hinge broken', cat: 'carpentry', prio: 'low', est: 600_00 },
  { title: 'Washing machine outlet blocked', cat: 'plumbing', prio: 'normal', est: null },
  { title: 'Lift out of order for 3 days', cat: 'society', prio: 'high', est: null },
  { title: 'Chimney filter needs replacing', cat: 'appliance', prio: 'low', est: 1_800_00 },
  { title: 'Bathroom tiles cracked near the drain', cat: 'plumbing', prio: 'normal', est: 7_500_00 },
];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export async function seedPropertyOps(db: SeedDb, core: CoreSeedResult, now = new Date()) {
  const orgId = core.orgId;
  const rand = rng(9090);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)]!;
  const agents = ['asha', 'ravi', 'neha'].map((k) => core.userIds[k]).filter((x): x is string => !!x);
  const frontDesk = core.userIds.frontdesk ?? agents[0]!;
  const manager = core.userIds.manager ?? agents[0]!;

  // Vendors
  const vendorIds: Record<string, string> = {};
  for (const [i, v] of VENDORS.entries()) {
    const digits = `900008${String(i + 1).padStart(4, '0')}`;
    const [row] = await db
      .insert(contacts)
      .values({
        organisationId: orgId, kind: 'company', fullName: v.person, companyName: v.name, primaryPhone: `+91${digits}`, phoneNormalized: digits,
        primaryEmail: `vendor${i + 1}@example.com`, roles: ['vendor'], city: 'Mumbai', ownerUserId: manager, createdBy: manager,
      })
      .returning({ id: contacts.id });
    vendorIds[v.cat] = row!.id;
  }

  // Leases (from lane A) with their tenants, else rental properties.
  const leaseRows = await db
    .select({ id: leases.id, propertyId: leases.propertyId, status: leases.status, start: leases.startDate, end: leases.endDate, agent: leases.agentUserId })
    .from(leases)
    .where(and(eq(leases.organisationId, orgId), isNull(leases.deletedAt)));
  const tenantOf = new Map<string, string>();
  if (leaseRows.length) {
    const parties = (await db.execute(sql`select lease_id, contact_id from lease_parties where role::text = 'tenant' and deleted_at is null`)) as unknown as { lease_id: string; contact_id: string }[];
    for (const p of parties) if (!tenantOf.has(p.lease_id)) tenantOf.set(p.lease_id, p.contact_id);
  }
  const rentProps = await db
    .selectDistinct({ id: listings.propertyId })
    .from(listings)
    .where(and(eq(listings.organisationId, orgId), isNull(listings.deletedAt), inArray(listings.listingType, ['rent', 'lease'])))
    .limit(60);
  const propIds = [...new Set([...leaseRows.map((l) => l.propertyId), ...rentProps.map((r) => r.id)])].slice(0, 60);
  if (!propIds.length) return { vendors: VENDORS.length, keys: 0, inspections: 0, maintenance: 0 };
  const propRows = await db
    .select({ id: properties.id, bhk: properties.bhk, segment: properties.segment, furnishing: properties.furnishingInventory })
    .from(properties)
    .where(inArray(properties.id, propIds));
  const propById = new Map(propRows.map((p) => [p.id, p] as const));

  // Keys: one set per property, some out, two overdue, a few with tenant or owner.
  let keys = 0;
  for (const [i, pid] of propIds.entries()) {
    const tag = `K-${String(101 + i)}`;
    const r = rand();
    const added = new Date(now.getTime() - (30 + i) * DAY);
    let state: Partial<typeof propertyKeys.$inferInsert> = { status: 'in_office', holderType: 'office' };
    const moves: (typeof keyMovements.$inferInsert)[] = [];
    if (i === 0 || i === 1) {
      // overdue with an agent
      const agent = agents[i % agents.length]!;
      const out = new Date(now.getTime() - (i === 0 ? 7 : 28) * HOUR);
      state = { status: 'checked_out', holderType: 'agent', holderUserId: agent, dueBackAt: new Date(out.getTime() + 4 * HOUR) };
      moves.push({ organisationId: orgId, keyId: '', action: 'check_out', toHolderType: 'agent', toUserId: agent, purpose: 'Site visit', dueBackAt: state.dueBackAt, occurredAt: out, createdBy: frontDesk });
    } else if (r < 0.15) {
      const agent = pick(agents);
      const out = new Date(now.getTime() - 1 * HOUR);
      state = { status: 'checked_out', holderType: 'agent', holderUserId: agent, dueBackAt: new Date(out.getTime() + 4 * HOUR) };
      moves.push({ organisationId: orgId, keyId: '', action: 'check_out', toHolderType: 'agent', toUserId: agent, purpose: 'Site visit', dueBackAt: state.dueBackAt, occurredAt: out, createdBy: frontDesk });
    } else if (r < 0.22) {
      const out = new Date(now.getTime() - 3 * HOUR);
      state = { status: 'checked_out', holderType: 'vendor', holderContactId: vendorIds.plumbing, dueBackAt: new Date(out.getTime() + 24 * HOUR) };
      moves.push({ organisationId: orgId, keyId: '', action: 'check_out', toHolderType: 'vendor', toContactId: vendorIds.plumbing, purpose: 'Plumbing repair', dueBackAt: state.dueBackAt, occurredAt: out, createdBy: frontDesk });
    } else if (r < 0.4) {
      const lease = leaseRows.find((l) => l.propertyId === pid && l.status === 'active');
      const tenant = lease ? tenantOf.get(lease.id) : undefined;
      if (tenant) {
        state = { status: 'with_tenant', holderType: 'tenant', holderContactId: tenant };
        moves.push({ organisationId: orgId, keyId: '', action: 'handover', toHolderType: 'tenant', toContactId: tenant, purpose: 'Move-in', occurredAt: new Date(`${lease!.start}T11:00:00+05:30`), createdBy: lease!.agent ?? frontDesk });
      }
    }
    const [k] = await db
      .insert(propertyKeys)
      .values({
        organisationId: orgId, propertyId: pid, label: pick(['Main door and bedroom keys', 'Main door, safety door and letterbox', 'Main door key and 2 bedroom keys', 'Office shutter and cabin keys']),
        tagNumber: tag, copies: 1 + Math.floor(rand() * 3), location: `${pick(['A', 'B', 'C'])}-${1 + Math.floor(rand() * 30)}`,
        ...state, createdBy: frontDesk, createdAt: added,
      })
      .returning({ id: propertyKeys.id });
    await db.insert(keyMovements).values([
      { organisationId: orgId, keyId: k!.id, action: 'check_in', toHolderType: 'office', purpose: 'Added to the register', occurredAt: added, createdBy: frontDesk },
      ...moves.map((m) => ({ ...m, keyId: k!.id })),
    ]);
    keys++;
  }

  // Inspections: a completed move-in on active leases; two ended leases get a move-out (one completed with damages,
  // one in progress), one periodic inspection scheduled for tomorrow.
  let ins = 0;
  const flag = (list: ChecklistItem[], n: number, cond: ChecklistItem['condition'], note: string) => {
    const out = list.map((x) => ({ ...x }));
    for (let j = 0; j < n; j++) {
      const at = Math.floor(rand() * out.length);
      out[at] = { ...out[at]!, condition: cond, note };
    }
    return out;
  };
  const withLease = leaseRows.slice(0, 14);
  for (const [i, l] of withLease.entries()) {
    const p = propById.get(l.propertyId);
    if (!p) continue;
    const inspector = l.agent ?? pick(agents);
    const base = buildChecklist(defaultRooms(p.bhk, p.segment !== 'residential'), p.furnishing);
    const moveIn = flag(base, 2, 'fair', 'Minor wear noted at move-in');
    const start = new Date(`${l.start}T10:00:00+05:30`);
    const meters = DEFAULT_METERS.map((m, j) => ({ meter: m, reading: 1000 + j * 300 + Math.floor(rand() * 500) }));
    await db.insert(inspections).values({
      organisationId: orgId, leaseId: l.id, propertyId: l.propertyId, kind: 'move_in', inspectorUserId: inspector,
      scheduledAt: start, completedAt: start, checklist: moveIn, meterReadings: meters, signedByTenantAt: start, signedByLandlordAt: start,
      createdBy: inspector, createdAt: start, updatedAt: start,
    });
    ins++;
    if (i < 2) {
      const out = new Date(now.getTime() - (i === 0 ? 2 : 0) * DAY);
      const moveOut = moveIn.map((x) => ({ room: x.room, item: x.item, condition: 'good' as const }));
      const damaged = i === 0 ? flag(moveOut, 3, 'damaged', 'Damage found at move-out') : moveOut;
      await db.insert(inspections).values({
        organisationId: orgId, leaseId: l.id, propertyId: l.propertyId, kind: 'move_out', inspectorUserId: inspector, scheduledAt: out,
        completedAt: i === 0 ? out : null, damagesPaise: i === 0 ? 5_000_00 : null, checklist: damaged,
        meterReadings: meters.map((m) => ({ meter: m.meter, reading: m.reading + 400 + Math.floor(rand() * 900) })),
        createdBy: inspector, createdAt: out, updatedAt: i === 0 ? out : new Date(out.getTime() + 60_000),
      });
      ins++;
    }
  }
  if (withLease[2]) {
    const p = propById.get(withLease[2].propertyId);
    if (p) {
      await db.insert(inspections).values({
        organisationId: orgId, leaseId: withLease[2].id, propertyId: p.id, kind: 'periodic', inspectorUserId: pick(agents),
        scheduledAt: new Date(now.getTime() + DAY), checklist: buildChecklist(defaultRooms(p.bhk, p.segment !== 'residential')),
        meterReadings: DEFAULT_METERS.map((m) => ({ meter: m, reading: 0 })), createdBy: manager,
      });
      ins++;
    }
  }

  // Maintenance requests across the statuses.
  const statuses = ['open', 'open', 'acknowledged', 'awaiting_owner_approval', 'in_progress', 'in_progress', 'resolved', 'closed', 'closed', 'rejected', 'open', 'acknowledged'] as const;
  let mr = 0;
  for (const [i, issue] of ISSUES.entries()) {
    const pid = propIds[(i * 3) % propIds.length]!;
    const lease = leaseRows.find((l) => l.propertyId === pid);
    const status = statuses[i]!;
    const created = new Date(now.getTime() - (i < 2 ? 2 * HOUR : (i + 1) * 0.8 * DAY));
    const assignee = i % 4 === 3 ? null : agents[i % agents.length]!;
    const approved = issue.est !== null && issue.est > 5_000_00 && status !== 'awaiting_owner_approval' && status !== 'open';
    const done = status === 'resolved' || status === 'closed';
    await db.insert(maintenanceRequests).values({
      organisationId: orgId, leaseId: lease?.id ?? null, propertyId: pid, raisedByContactId: lease ? (tenantOf.get(lease.id) ?? null) : null,
      title: issue.title, description: i % 2 ? 'Reported by the tenant on WhatsApp. Photos to follow.' : null, category: issue.cat, priority: issue.prio,
      status, assignedUserId: assignee, vendorContactId: status === 'open' ? null : (vendorIds[issue.cat] ?? null), estimatePaise: status === 'open' ? null : issue.est,
      ownerApprovedAt: approved ? new Date(created.getTime() + 6 * HOUR) : null, resolvedAt: done ? new Date(created.getTime() + 2 * DAY) : null,
      actualCostPaise: done && issue.est !== null ? Math.round(issue.est * 0.9) : status === 'closed' ? 0 : null,
      costBorneBy: done ? (i % 2 ? 'owner' : 'tenant') : null, visibleToTenant: issue.cat !== 'society', visibleToLandlord: true,
      createdBy: assignee ?? manager, createdAt: created, updatedAt: created,
    });
    mr++;
  }
  return { vendors: VENDORS.length, keys, inspections: ins, maintenance: mr };
}
