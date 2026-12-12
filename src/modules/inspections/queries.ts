// Inspection reads. Org scoped by RLS through withOrg; data scope from the leases module on the inspector column.
import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { storage } from '@/integrations/storage';
import type { Session } from '@/lib/auth/types';
import { scopeWhere } from '@/lib/rbac';
import { inspections } from '@/db/schema';
import { PROPERTY_JOINS, PROPERTY_LABEL } from './property-sql';
import { compareInspections, inspectionStatus, type ChecklistItem, type InspectionKind, type MeterReading } from './service';
import type { InspectionDetail, InspectionRow } from './types';

type Row = {
  id: string; kind: InspectionKind; property_id: string; property: string; lease_id: string | null; lease_code: string | null;
  inspector: string | null; scheduled_at: string | null; completed_at: string | null; signed_t: string | null; signed_l: string | null;
  flagged: number; items: number; damages_paise: string | number | null; touched: boolean;
};

const iso = (d: string | Date | null) => (d ? new Date(d).toISOString() : null);

function toRow(r: Row): InspectionRow {
  return {
    id: r.id,
    kind: r.kind,
    status: inspectionStatus({ completedAt: r.completed_at, signedByTenantAt: r.signed_t, signedByLandlordAt: r.signed_l, touched: r.touched }),
    propertyId: r.property_id,
    property: r.property,
    leaseId: r.lease_id,
    leaseCode: r.lease_code,
    inspector: r.inspector,
    scheduledAt: iso(r.scheduled_at),
    completedAt: iso(r.completed_at),
    flagged: Number(r.flagged),
    items: Number(r.items),
    damagesPaise: r.damages_paise === null ? null : Number(r.damages_paise),
  };
}

export function inspectionScope(session: Session, perm: 'view' | 'edit' = 'view'): SQL {
  return scopeWhere(session, 'leases', perm, inspections.inspectorUserId) ?? sql`true`;
}

function base(where: SQL): SQL {
  return sql`
    select x.id, x.kind, x.property_id, ${PROPERTY_LABEL} as property, x.lease_id, ls.code as lease_code, u.full_name as inspector,
      x.scheduled_at, x.completed_at, x.signed_by_tenant_at as signed_t, x.signed_by_landlord_at as signed_l,
      (select count(*) from jsonb_array_elements(x.checklist) e where e->>'condition' <> 'good')::int as flagged,
      jsonb_array_length(x.checklist) as items, x.damages_paise,
      (x.updated_at > x.created_at + interval '1 second') as touched
    from inspections x ${PROPERTY_JOINS}
    left join leases ls on ls.id = x.lease_id
    left join users u on u.id = x.inspector_user_id
    where x.deleted_at is null and ${where}`;
}

export async function listInspections(tx: Tx, session: Session, f: { kind?: InspectionKind; open?: boolean } = {}): Promise<InspectionRow[]> {
  const conds: SQL[] = [inspectionScope(session)];
  if (f.kind) conds.push(sql`x.kind = ${f.kind}`);
  if (f.open) conds.push(sql`x.completed_at is null`);
  const rows = (await tx.execute<Row>(sql`${base(sql.join(conds, sql` and `))}
    order by (x.completed_at is null) desc, coalesce(x.completed_at, x.scheduled_at, x.created_at) desc limit 300`)) as unknown as Row[];
  return rows.map(toRow);
}

type Full = Row & { checklist: ChecklistItem[]; meter_readings: MeterReading[]; lease_id: string | null };

async function signPhotos(tx: Tx, ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const rows = (await tx.execute<{ id: string; bucket: string; storage_key: string }>(sql`
    select id, bucket, storage_key from media where id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}) and deleted_at is null`)) as unknown as {
    id: string; bucket: 'private-docs' | 'public-media'; storage_key: string;
  }[];
  const out: Record<string, string> = {};
  for (const r of rows) out[r.id] = storage().url(r.bucket, r.storage_key, { expiresInSeconds: 3600 });
  return out;
}

/** Latest completed move-in for the same lease (or, failing that, the same property) before this inspection. */
export async function findBaseline(tx: Tx, i: { id: string; propertyId: string; leaseId: string | null }) {
  const [b] = (await tx.execute<{ id: string; completed_at: string | null; checklist: ChecklistItem[]; meter_readings: MeterReading[] }>(sql`
    select id, completed_at, checklist, meter_readings from inspections
    where deleted_at is null and kind = 'move_in' and id <> ${i.id} and completed_at is not null
      and ${i.leaseId ? sql`(lease_id = ${i.leaseId} or (lease_id is null and property_id = ${i.propertyId}))` : sql`property_id = ${i.propertyId}`}
    order by (lease_id is not distinct from ${i.leaseId}) desc, completed_at desc limit 1`)) as unknown as {
    id: string; completed_at: string | null; checklist: ChecklistItem[]; meter_readings: MeterReading[];
  }[];
  return b ? { id: b.id, completedAt: iso(b.completed_at), checklist: b.checklist, meterReadings: b.meter_readings } : null;
}

/** Deposit agreed on the lease (the ledger balance is the deposit lane's job). Null when there is no lease. */
export async function leaseDeposit(tx: Tx, leaseId: string | null): Promise<number | null> {
  if (!leaseId) return null;
  const [r] = (await tx.execute<{ d: string | null }>(sql`select deposit_paise as d from leases where id = ${leaseId}`)) as unknown as { d: string | null }[];
  return r?.d ? Number(r.d) : null;
}

export async function getInspection(tx: Tx, session: Session, id: string): Promise<InspectionDetail | null> {
  const [r] = (await tx.execute<Full>(sql`
    select q.*, x.checklist, x.meter_readings from (${base(sql`x.id = ${id} and ${inspectionScope(session)}`)}) q
    join inspections x on x.id = q.id`)) as unknown as Full[];
  if (!r) return null;
  const row = toRow(r);
  const baseline = r.kind === 'move_out' ? await findBaseline(tx, { id: r.id, propertyId: r.property_id, leaseId: r.lease_id }) : null;
  const ids = new Set<string>();
  for (const it of [...r.checklist, ...(baseline?.checklist ?? [])]) for (const m of it.mediaIds ?? []) ids.add(m);
  for (const m of r.meter_readings) if (m.mediaId) ids.add(m.mediaId);
  return {
    ...row,
    checklist: r.checklist,
    meterReadings: r.meter_readings,
    signedByTenantAt: iso(r.signed_t),
    signedByLandlordAt: iso(r.signed_l),
    photos: await signPhotos(tx, [...ids]),
    baseline,
    comparison: r.kind === 'move_out' ? compareInspections(baseline, { checklist: r.checklist, meterReadings: r.meter_readings }) : null,
    depositHeldPaise: await leaseDeposit(tx, r.lease_id),
  };
}

export async function inspectorOptions(tx: Tx): Promise<{ id: string; name: string }[]> {
  return (await tx.execute<{ id: string; name: string }>(sql`
    select u.id, u.full_name as name from users u
    where u.deleted_at is null and u.is_active and u.is_super_admin = false order by u.full_name limit 100`)) as unknown as { id: string; name: string }[];
}
