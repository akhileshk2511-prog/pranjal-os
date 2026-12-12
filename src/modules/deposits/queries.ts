// Deposits overview: one row per lease with its ledger balances.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { leases } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { scopeWhere } from '@/lib/rbac';

export type DepositFilter = 'held' | 'pending' | 'refund_due' | 'settled' | 'all';

export interface DepositRow {
  leaseId: string;
  code: string;
  status: string;
  endDate: string;
  place: string;
  tenant: string | null;
  agreedPaise: number;
  receivedPaise: number;
  heldByUsPaise: number;
  heldByLandlordPaise: number;
  deductionsPaise: number;
  refundedPaise: number;
}

type Raw = {
  lease_id: string;
  code: string;
  status: string;
  end_date: string;
  place: string | null;
  tenant: string | null;
  agreed: string;
  received: string;
  held_us: string;
  held_ll: string;
  deductions: string;
  refunded: string;
};

export async function listDeposits(session: Session, filter: DepositFilter = 'held'): Promise<{ rows: DepositRow[]; totals: { heldByUsPaise: number; heldByLandlordPaise: number; pendingPaise: number; refundDuePaise: number } }> {
  const scope = scopeWhere(session, 'leases', 'view', leases.agentUserId);
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = (await tx.execute<Raw>(sql`
      with bal as (
        select lease_id,
          sum(case when account = 'tenant' then (case when side = 'credit' then amount_paise else -amount_paise end) else 0 end) as received,
          sum(case when account = 'held_by_pranjal' then (case when side = 'debit' then amount_paise else -amount_paise end) else 0 end) as held_us,
          sum(case when account = 'held_by_landlord' then (case when side = 'debit' then amount_paise else -amount_paise end) else 0 end) as held_ll,
          sum(case when account = 'deductions' then (case when side = 'debit' then amount_paise else -amount_paise end) else 0 end) as deductions,
          sum(case when account = 'refunded' then (case when side = 'debit' then amount_paise else -amount_paise end) else 0 end) as refunded
        from deposit_ledger_entries group by lease_id
      )
      select ls.id as lease_id, ls.code, ls.status, ls.end_date::text as end_date, coalesce(b.name, l.title, 'Property') as place,
        (select c.full_name from lease_parties lp join contacts c on c.id = lp.contact_id where lp.lease_id = ls.id and lp.role = 'licensee' and lp.deleted_at is null order by lp.is_primary desc limit 1) as tenant,
        ls.deposit_paise as agreed, coalesce(bal.received, 0) as received, coalesce(bal.held_us, 0) as held_us, coalesce(bal.held_ll, 0) as held_ll,
        coalesce(bal.deductions, 0) as deductions, coalesce(bal.refunded, 0) as refunded
      from leases ls
      join properties p on p.id = ls.property_id
      left join buildings b on b.id = p.building_id
      left join listings l on l.id = ls.listing_id
      left join bal on bal.lease_id = ls.id
      where ls.deleted_at is null and ls.status <> 'draft'
        ${scope ? sql`and ls.id in (select id from leases where ${scope})` : sql``}
      order by ls.end_date asc
      limit 1000`)) as unknown as Raw[];
    const all: DepositRow[] = rows.map((r) => ({
      leaseId: r.lease_id,
      code: r.code,
      status: r.status,
      endDate: r.end_date,
      place: r.place ?? 'Property',
      tenant: r.tenant,
      agreedPaise: Number(r.agreed),
      receivedPaise: Number(r.received),
      heldByUsPaise: Number(r.held_us),
      heldByLandlordPaise: Number(r.held_ll),
      deductionsPaise: Number(r.deductions),
      refundedPaise: Number(r.refunded),
    }));
    const ended = (r: DepositRow) => r.status === 'expired' || r.status === 'terminated' || r.status === 'renewed';
    const held = (r: DepositRow) => r.heldByUsPaise + r.heldByLandlordPaise;
    const pick = (r: DepositRow) => {
      switch (filter) {
        case 'held':
          return held(r) > 0;
        case 'pending':
          return r.receivedPaise < r.agreedPaise && !ended(r);
        case 'refund_due':
          return ended(r) && held(r) > 0 && r.status !== 'renewed';
        case 'settled':
          return r.receivedPaise > 0 && held(r) === 0;
        default:
          return true;
      }
    };
    return {
      rows: all.filter(pick),
      totals: {
        heldByUsPaise: all.reduce((s, r) => s + r.heldByUsPaise, 0),
        heldByLandlordPaise: all.reduce((s, r) => s + r.heldByLandlordPaise, 0),
        pendingPaise: all.filter((r) => !ended(r)).reduce((s, r) => s + Math.max(r.agreedPaise - r.receivedPaise, 0), 0),
        refundDuePaise: all.filter((r) => ended(r) && r.status !== 'renewed').reduce((s, r) => s + held(r), 0),
      },
    };
  });
}
