// Key register reads. Org scoped by RLS; data scope on the current holder, falling back to who added the key.
import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { scopeWhere } from '@/lib/rbac';
import { PROPERTY_JOINS, PROPERTY_LABEL } from '@/modules/inspections/property-sql';
import type { HolderType, KeyAction, KeyStatus } from './service';
import type { KeyFilter, KeyMovementRow, KeyRow } from './types';

export function keyScope(session: Session, perm: 'view' | 'edit' = 'view'): SQL {
  return scopeWhere(session, 'keys', perm, sql.raw('coalesce(x.holder_user_id, x.created_by)') as never) ?? sql`true`;
}

type Row = {
  id: string; tag_number: string | null; label: string; copies: number; location: string | null; property_id: string; property: string;
  status: KeyStatus; holder_type: HolderType; holder: string | null; holder_user_id: string | null; due_back_at: string | null;
  overdue: boolean; last_moved_at: string | null;
};

const iso = (d: string | null) => (d ? new Date(d).toISOString() : null);

export async function listKeys(tx: Tx, session: Session, filter: KeyFilter = 'all', q = ''): Promise<KeyRow[]> {
  const conds: SQL[] = [keyScope(session)];
  if (filter === 'out') conds.push(sql`x.status = 'checked_out'`);
  if (filter === 'overdue') conds.push(sql`x.status = 'checked_out' and x.due_back_at < now()`);
  if (filter === 'in_office') conds.push(sql`x.status = 'in_office'`);
  if (filter === 'mine') conds.push(sql`x.holder_user_id = ${session.userId}`);
  const term = q.trim().slice(0, 60);
  if (term) conds.push(sql`(x.tag_number ilike ${`%${term}%`} or x.label ilike ${`%${term}%`} or b.name ilike ${`%${term}%`})`);
  const rows = (await tx.execute<Row>(sql`
    select x.id, x.tag_number, x.label, x.copies, x.location, x.property_id, ${PROPERTY_LABEL} as property, x.status, x.holder_type,
      coalesce(hu.full_name, hc.full_name) as holder, x.holder_user_id, x.due_back_at,
      (x.status = 'checked_out' and x.due_back_at < now()) as overdue,
      (select max(occurred_at) from key_movements km where km.key_id = x.id) as last_moved_at
    from property_keys x ${PROPERTY_JOINS}
    left join users hu on hu.id = x.holder_user_id
    left join contacts hc on hc.id = x.holder_contact_id
    where x.deleted_at is null and ${sql.join(conds, sql` and `)}
    order by (x.status = 'checked_out' and x.due_back_at < now()) desc, (x.status = 'checked_out') desc, x.tag_number nulls last
    limit 500`)) as unknown as Row[];
  return rows.map((r) => ({
    id: r.id, tagNumber: r.tag_number, label: r.label, copies: Number(r.copies), location: r.location, propertyId: r.property_id,
    property: r.property, status: r.status, holderType: r.holder_type, holder: r.holder, holderUserId: r.holder_user_id,
    dueBackAt: iso(r.due_back_at), overdue: r.overdue, lastMovedAt: iso(r.last_moved_at),
  }));
}

export async function keyCounts(tx: Tx, session: Session): Promise<{ total: number; out: number; overdue: number; inOffice: number }> {
  const [r] = (await tx.execute<{ total: number; out: number; overdue: number; in_office: number }>(sql`
    select count(*)::int as total,
      count(*) filter (where x.status = 'checked_out')::int as out,
      count(*) filter (where x.status = 'checked_out' and x.due_back_at < now())::int as overdue,
      count(*) filter (where x.status = 'in_office')::int as in_office
    from property_keys x where x.deleted_at is null and ${keyScope(session)}`)) as unknown as { total: number; out: number; overdue: number; in_office: number }[];
  return { total: r?.total ?? 0, out: r?.out ?? 0, overdue: r?.overdue ?? 0, inOffice: r?.in_office ?? 0 };
}

export async function keyHistory(tx: Tx, session: Session, keyId: string): Promise<KeyMovementRow[] | null> {
  const [visible] = (await tx.execute<{ id: string }>(sql`select x.id from property_keys x where x.id = ${keyId} and x.deleted_at is null and ${keyScope(session)}`)) as unknown as { id: string }[];
  if (!visible) return null;
  const rows = (await tx.execute<{
    id: string; action: KeyAction; to: string | null; to_holder_type: HolderType | null; purpose: string | null; due_back_at: string | null; occurred_at: string; by: string | null;
  }>(sql`
    select m.id, m.action, coalesce(tu.full_name, tc.full_name) as to, m.to_holder_type, m.purpose, m.due_back_at, m.occurred_at, cu.full_name as by
    from key_movements m
    left join users tu on tu.id = m.to_user_id
    left join contacts tc on tc.id = m.to_contact_id
    left join users cu on cu.id = m.created_by
    where m.key_id = ${keyId} order by m.occurred_at desc limit 50`)) as unknown as {
    id: string; action: KeyAction; to: string | null; to_holder_type: HolderType | null; purpose: string | null; due_back_at: string | null; occurred_at: string; by: string | null;
  }[];
  return rows.map((r) => ({ id: r.id, action: r.action, to: r.to, toHolderType: r.to_holder_type, purpose: r.purpose, dueBackAt: iso(r.due_back_at), occurredAt: new Date(r.occurred_at).toISOString(), by: r.by }));
}

export async function agentOptions(tx: Tx): Promise<{ id: string; name: string }[]> {
  return (await tx.execute<{ id: string; name: string }>(sql`
    select id, full_name as name from users where deleted_at is null and is_active and is_super_admin = false order by full_name limit 100`)) as unknown as { id: string; name: string }[];
}

/** Contact search for holder, vendor and tenant pickers. Optional role filter (vendor, tenant, owner, landlord). */
export async function searchContacts(tx: Tx, q: string, role?: string): Promise<{ id: string; name: string; sub: string | null }[]> {
  const term = q.trim().slice(0, 60);
  const roleCond = role ? sql`and ${role} = any(c.roles::text[])` : sql``;
  return (await tx.execute<{ id: string; name: string; sub: string | null }>(sql`
    select c.id, c.full_name as name, coalesce(c.company_name, array_to_string(c.roles::text[], ', ')) as sub from contacts c
    where c.deleted_at is null ${roleCond}
      ${term ? sql`and (c.full_name ilike ${`%${term}%`} or c.company_name ilike ${`%${term}%`} or c.phone_normalized like ${`%${term.replace(/\D/g, '') || '~'}%`})` : sql``}
    order by c.full_name limit 8`)) as unknown as { id: string; name: string; sub: string | null }[];
}
