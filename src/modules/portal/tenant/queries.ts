// Tenant portal reads: the tenant's leases, rent, deposit, renewal and repairs. Every query is pinned to the
// signed-in contact through lease_parties; RLS pins the org.
import 'server-only';
import { sql } from 'drizzle-orm';
import { pgArray } from '@/modules/outbound/sql';
import { withOrg, type Tx } from '@/db/client';
import { storage } from '@/integrations/storage';
import { summarise, type DepositAccount, type DepositSummary } from '@/modules/deposits/service';
import { lockInEndsOn, noticeBy, renewalDraft, type RenewalDraft } from '@/modules/leases/service';
import type { PortalViewer } from './viewer';
import { rentPosition, TENANT_REPAIR_LABEL, type RentPosition, type RentRow } from './service';

export interface TenantLease {
  id: string;
  code: string;
  status: string;
  renewalStatus: string;
  title: string;
  address: string | null;
  startDate: string;
  endDate: string;
  rentPaise: number;
  depositPaise: number;
  rentDueDay: number | null;
  lockInEnds: string | null;
  noticeBy: string | null;
  noticeDays: number;
  registrationStatus: string | null;
  policeVerification: string | null;
  agent: { name: string; phone: string | null } | null;
  agreementUrl: string | null;
  rent: RentPosition;
  schedule: RentRow[];
  deposit: DepositSummary;
  renewal: RenewalDraft | null;
}

export interface TenantRepair {
  id: string;
  ref: string;
  title: string;
  category: string;
  priority: string;
  status: string;
  statusLabel: string;
  createdAt: string;
  resolvedAt: string | null;
  leaseCode: string | null;
  raisedByMe: boolean;
}

const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const day = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 10) : new Date(v as Date).toISOString().slice(0, 10));

/** Leases where this contact is the licensee or an occupant. Newest first; drafts are hidden. */
export async function myLeaseIds(tx: Tx, contactId: string): Promise<string[]> {
  const rows = await tx.execute<{ id: string }>(sql`
    select l.id from leases l join lease_parties p on p.lease_id = l.id and p.deleted_at is null
    where p.contact_id = ${contactId} and p.role in ('licensee', 'occupant') and l.deleted_at is null and l.status <> 'draft'
    group by l.id, l.end_date order by l.end_date desc limit 10`);
  return rows.map((r) => r.id);
}

export async function tenantLeases(v: PortalViewer, today = new Date().toISOString().slice(0, 10)): Promise<TenantLease[]> {
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const ids = await myLeaseIds(tx, v.contactId);
    if (!ids.length) return [];
    const [rows, sched, ledger] = await Promise.all([
      tx.execute<{
        id: string; code: string; status: string; renewal_status: string; title: string | null; prop_address: string | null; b_name: string | null;
        b_address: string | null; wing: string | null; start_date: string; end_date: string; rent: string; deposit: string; rent_due_day: number | null;
        lock_in_months: number | null; notice_period_days: number | null; registration_status: string | null; police_verification: string | null;
        escalation_percent: string | null; escalation_every_months: number | null; agent: string | null; agent_phone: string | null;
        bucket: string | null; storage_key: string | null;
      }>(sql`
        select l.id, l.code, l.status::text as status, l.renewal_status::text as renewal_status, li.title, pr.address as prop_address, b.name as b_name,
          b.address as b_address, pr.wing, l.start_date::text as start_date, l.end_date::text as end_date, l.rent_paise_monthly as rent, l.deposit_paise as deposit,
          l.rent_due_day, l.lock_in_months, l.notice_period_days, l.registration_status::text as registration_status, l.police_verification::text as police_verification,
          l.escalation_percent, l.escalation_every_months, u.full_name as agent, u.phone as agent_phone, m.bucket, m.storage_key
        from leases l
        left join listings li on li.id = l.listing_id
        left join properties pr on pr.id = l.property_id
        left join buildings b on b.id = pr.building_id
        left join users u on u.id = l.agent_user_id
        left join media m on m.id = l.agreement_media_id and m.deleted_at is null
        where l.id = any(${pgArray(ids)}::uuid[])`),
      tx.execute<{ lease_id: string; due_date: string; amount_paise: string; paid_paise: string; status: string }>(sql`
        select lease_id, due_date::text as due_date, amount_paise, paid_paise, status::text as status
        from rent_schedules where lease_id = any(${pgArray(ids)}::uuid[]) and deleted_at is null order by due_date`),
      tx.execute<{ lease_id: string; account: DepositAccount; side: 'debit' | 'credit'; amount_paise: string }>(sql`
        select lease_id, account::text as account, side::text as side, amount_paise from deposit_ledger_entries where lease_id = any(${pgArray(ids)}::uuid[])`),
    ]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => !!r)
      .map((r) => {
        const schedule: RentRow[] = sched.filter((s) => s.lease_id === r.id).map((s) => ({ dueDate: day(s.due_date), amountPaise: n(s.amount_paise), paidPaise: n(s.paid_paise), status: s.status }));
        const entries = ledger.filter((e) => e.lease_id === r.id).map((e) => ({ account: e.account, side: e.side, amountPaise: n(e.amount_paise) }));
        const startDate = day(r.start_date);
        const endDate = day(r.end_date);
        const open = ['due_90', 'due_60', 'due_30', 'in_negotiation'].includes(r.renewal_status) && (r.status === 'active' || r.status === 'notice_period');
        const place = [r.wing ? `Wing ${r.wing}` : null, r.b_name].filter(Boolean).join(', ');
        return {
          id: r.id,
          code: r.code,
          status: r.status,
          renewalStatus: r.renewal_status,
          title: r.title ?? (place || `Lease ${r.code}`),
          address: r.b_address ?? r.prop_address,
          startDate,
          endDate,
          rentPaise: n(r.rent),
          depositPaise: n(r.deposit),
          rentDueDay: r.rent_due_day,
          lockInEnds: lockInEndsOn(startDate, r.lock_in_months),
          noticeBy: r.notice_period_days ? noticeBy(endDate, r.notice_period_days) : null,
          noticeDays: r.notice_period_days ?? 0,
          registrationStatus: r.registration_status,
          policeVerification: r.police_verification,
          agent: r.agent ? { name: r.agent, phone: r.agent_phone } : null,
          agreementUrl: r.bucket && r.storage_key ? storage().url(r.bucket as 'private-docs', r.storage_key, { expiresInSeconds: 600 }) : null,
          rent: rentPosition(schedule, today),
          schedule,
          deposit: summarise(entries, n(r.deposit)),
          renewal: open
            ? renewalDraft({
                startDate,
                endDate,
                rentPaiseMonthly: n(r.rent),
                depositPaise: n(r.deposit),
                escalationPercent: r.escalation_percent === null ? null : Number(r.escalation_percent),
                escalationEveryMonths: r.escalation_every_months,
              })
            : null,
        };
      });
  });
}

export async function tenantRepairs(v: PortalViewer, limit = 50): Promise<TenantRepair[]> {
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const ids = await myLeaseIds(tx, v.contactId);
    const rows = await tx.execute<{
      id: string; title: string; category: string; priority: string; status: string; created_at: string; resolved_at: string | null; code: string | null; raised_by_contact_id: string | null;
    }>(sql`
      select r.id, r.title, r.category, r.priority::text as priority, r.status::text as status, r.created_at, r.resolved_at, l.code, r.raised_by_contact_id
      from maintenance_requests r left join leases l on l.id = r.lease_id
      where r.deleted_at is null
        and (r.raised_by_contact_id = ${v.contactId} or (r.visible_to_tenant and r.lease_id = any(${pgArray(ids)}::uuid[])))
      order by r.created_at desc limit ${limit}`);
    return rows.map((r) => ({
      id: r.id,
      ref: `MR-${r.id.replace(/-/g, '').slice(-5).toUpperCase()}`,
      title: r.title,
      category: r.category,
      priority: r.priority,
      status: r.status,
      statusLabel: TENANT_REPAIR_LABEL[r.status] ?? r.status,
      createdAt: new Date(r.created_at).toISOString(),
      resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
      leaseCode: r.code,
      raisedByMe: r.raised_by_contact_id === v.contactId,
    }));
  });
}
