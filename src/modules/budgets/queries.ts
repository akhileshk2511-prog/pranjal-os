import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';

export interface BudgetRow {
  id: string;
  campaign: string | null;
  amountPaise: number;
  periodStart: string;
  periodEnd: string;
  justification: string | null;
  status: string;
  requestedBy: string;
  requestedById: string;
  decidedBy: string | null;
  note: string | null;
  createdAt: string;
}

export async function listBudgets(s: Session): Promise<BudgetRow[]> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select b.id, c.name as campaign, b.amount_paise::float8 as "amountPaise", b.period_start::text as "periodStart", b.period_end::text as "periodEnd",
        b.justification, b.status, u.full_name as "requestedBy", b.requested_by as "requestedById", d.full_name as "decidedBy", a.note, b.created_at as "createdAt"
      from budget_requests b join users u on u.id = b.requested_by left join campaigns c on c.id = b.campaign_id
        left join approval_requests a on a.id = b.approval_request_id left join users d on d.id = a.approver_id
      where b.deleted_at is null order by (b.status = 'pending') desc, b.created_at desc limit 200`)) as unknown as BudgetRow[];
    return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt).toISOString() }));
  });
}

export async function campaignOptions(s: Session): Promise<{ id: string; name: string }[]> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) =>
    (await tx.execute(sql`select id, name from campaigns where deleted_at is null and status <> 'ended' order by name`)) as unknown as { id: string; name: string }[],
  );
}
