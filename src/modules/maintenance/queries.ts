// Maintenance reads. Org scoped by RLS; data scope on the assignee, falling back to who raised it in the CRM.
import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { storage } from '@/integrations/storage';
import type { Session } from '@/lib/auth/types';
import { scopeWhere } from '@/lib/rbac';
import { PROPERTY_JOINS, PROPERTY_LABEL } from '@/modules/inspections/property-sql';
import { isBreached, type Category, type CostBorneBy, type MaintenanceStatus, type Priority } from './service';
import type { MaintenanceDetail, MaintenanceFilter, MaintenanceRow } from './types';

export function maintenanceScope(session: Session, perm: 'view' | 'edit' = 'view'): SQL {
  return scopeWhere(session, 'maintenance', perm, sql.raw('coalesce(maintenance_requests.assigned_user_id, maintenance_requests.created_by)') as never) ?? sql`true`;
}

type Row = {
  id: string; title: string; category: Category | null; priority: Priority; status: MaintenanceStatus; property_id: string; property: string;
  lease_id: string | null; lease_code: string | null; raised_by: string | null; assigned_user_id: string | null; assignee: string | null;
  vendor_contact_id: string | null; vendor: string | null; estimate_paise: string | null; actual_cost_paise: string | null; cost_borne_by: CostBorneBy | null;
  owner_approved_at: string | null; resolved_at: string | null; created_at: string; visible_to_tenant: boolean; visible_to_landlord: boolean;
  photo_count: number; description: string | null; media_ids: string[];
};

const iso = (d: string | null) => (d ? new Date(d).toISOString() : null);
const num = (v: string | null) => (v === null ? null : Number(v));

/** Short reference for people: MR- plus the last 5 hex characters of the id, upper case. */
export const refOf = (id: string) => `MR-${id.replace(/-/g, '').slice(-5).toUpperCase()}`;

function toRow(r: Row, now: Date): MaintenanceRow {
  return {
    id: r.id, ref: refOf(r.id), title: r.title, category: r.category ?? 'other', priority: r.priority, status: r.status, propertyId: r.property_id,
    property: r.property, leaseId: r.lease_id, leaseCode: r.lease_code, raisedBy: r.raised_by, assignedUserId: r.assigned_user_id,
    assignee: r.assignee, vendorContactId: r.vendor_contact_id, vendor: r.vendor, estimatePaise: num(r.estimate_paise),
    actualCostPaise: num(r.actual_cost_paise), costBorneBy: r.cost_borne_by, ownerApprovedAt: iso(r.owner_approved_at),
    resolvedAt: iso(r.resolved_at), createdAt: new Date(r.created_at).toISOString(), visibleToTenant: r.visible_to_tenant,
    visibleToLandlord: r.visible_to_landlord, photoCount: Number(r.photo_count),
    breached: isBreached({ status: r.status, priority: r.priority, createdAt: r.created_at }, now),
  };
}

function base(where: SQL): SQL {
  return sql`
    select x.id, x.title, x.category, x.priority, x.status, x.property_id, ${PROPERTY_LABEL} as property, x.lease_id, ls.code as lease_code,
      rc.full_name as raised_by, x.assigned_user_id, au.full_name as assignee, x.vendor_contact_id, coalesce(vc.company_name, vc.full_name) as vendor,
      x.estimate_paise, x.actual_cost_paise, x.cost_borne_by, x.owner_approved_at, x.resolved_at, x.created_at,
      x.visible_to_tenant, x.visible_to_landlord, cardinality(x.media_ids) as photo_count, x.description, x.media_ids
    from maintenance_requests x ${PROPERTY_JOINS}
    left join leases ls on ls.id = x.lease_id
    left join contacts rc on rc.id = x.raised_by_contact_id
    left join users au on au.id = x.assigned_user_id
    left join contacts vc on vc.id = x.vendor_contact_id
    where x.deleted_at is null and ${where}`;
}

/** The scope SQL names the table; inside base() the table is aliased x, so map it. */
function scopeX(session: Session, perm: 'view' | 'edit' = 'view'): SQL {
  return scopeWhere(session, 'maintenance', perm, sql.raw('coalesce(x.assigned_user_id, x.created_by)') as never) ?? sql`true`;
}

export async function listRequests(tx: Tx, session: Session, filter: MaintenanceFilter = 'open', now = new Date()): Promise<MaintenanceRow[]> {
  const conds: SQL[] = [scopeX(session)];
  if (filter === 'open') conds.push(sql`x.status not in ('resolved','closed','rejected')`);
  if (filter === 'mine') conds.push(sql`x.assigned_user_id = ${session.userId} and x.status not in ('closed','rejected')`);
  if (filter === 'approval') conds.push(sql`x.status = 'awaiting_owner_approval'`);
  if (filter === 'done') conds.push(sql`x.status in ('resolved','closed','rejected')`);
  const rows = (await tx.execute<Row>(sql`${base(sql.join(conds, sql` and `))}
    order by case x.priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end, x.created_at desc limit 300`)) as unknown as Row[];
  return rows.map((r) => toRow(r, now));
}

export async function requestCounts(tx: Tx, session: Session): Promise<{ open: number; approval: number; urgent: number; spendPaise: number }> {
  const [r] = (await tx.execute<{ open: number; approval: number; urgent: number; spend: string | null }>(sql`
    select count(*) filter (where x.status not in ('resolved','closed','rejected'))::int as open,
      count(*) filter (where x.status = 'awaiting_owner_approval')::int as approval,
      count(*) filter (where x.priority = 'urgent' and x.status not in ('resolved','closed','rejected'))::int as urgent,
      sum(x.actual_cost_paise) filter (where x.resolved_at > now() - interval '30 days') as spend
    from maintenance_requests x where x.deleted_at is null and ${scopeX(session)}`)) as unknown as { open: number; approval: number; urgent: number; spend: string | null }[];
  return { open: r?.open ?? 0, approval: r?.approval ?? 0, urgent: r?.urgent ?? 0, spendPaise: Number(r?.spend ?? 0) };
}

export async function getRequest(tx: Tx, session: Session, id: string, now = new Date()): Promise<MaintenanceDetail | null> {
  const [r] = (await tx.execute<Row>(base(sql`x.id = ${id} and ${scopeX(session)}`))) as unknown as Row[];
  if (!r) return null;
  const photos: { id: string; url: string }[] = [];
  if (r.media_ids.length) {
    const m = (await tx.execute<{ id: string; bucket: 'private-docs' | 'public-media'; storage_key: string }>(sql`
      select id, bucket, storage_key from media where id in (${sql.join(r.media_ids.map((i) => sql`${i}::uuid`), sql`, `)}) and deleted_at is null`)) as unknown as {
      id: string; bucket: 'private-docs' | 'public-media'; storage_key: string;
    }[];
    const byId = new Map(m.map((x) => [x.id, x] as const));
    for (const mid of r.media_ids) {
      const x = byId.get(mid);
      if (x) photos.push({ id: mid, url: storage().url(x.bucket, x.storage_key, { expiresInSeconds: 3600 }) });
    }
  }
  const history = (await tx.execute<{ at: string; by: string | null; summary: string | null }>(sql`
    select a.created_at as at, u.full_name as by, a.summary from audit_logs a left join users u on u.id = a.actor_id
    where a.entity_type = 'maintenance_requests' and a.entity_id = ${id} order by a.created_at desc limit 30`)) as unknown as { at: string; by: string | null; summary: string | null }[];
  return {
    ...toRow(r, now),
    description: r.description,
    photos,
    history: history.map((h) => ({ at: new Date(h.at).toISOString(), by: h.by, summary: h.summary ?? 'Updated' })),
  };
}
