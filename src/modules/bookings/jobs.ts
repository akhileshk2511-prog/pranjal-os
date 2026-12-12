// Daily finance run (worker, with the morning digest): raise demands for stages that became due, mark overdue
// demands and store their delay interest. One transaction per organisation.
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { dailyFinanceTx } from './service';

export async function financeDaily(): Promise<{ orgs: number; raised: number; overdue: number }> {
  const orgs = (await ownerDb().execute(sql`select distinct organisation_id as id from bookings where status = 'confirmed' and deleted_at is null`)) as unknown as { id: string }[];
  let raised = 0;
  let overdue = 0;
  for (const o of orgs) {
    const r = await withOrg({ orgId: o.id, userId: null }, (tx) => dailyFinanceTx(tx, o.id));
    raised += r.raised;
    overdue += r.overdue;
  }
  return { orgs: orgs.length, raised, overdue };
}
