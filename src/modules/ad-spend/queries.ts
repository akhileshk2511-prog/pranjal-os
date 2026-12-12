import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';

export interface SpendDay {
  date: string;
  meta: number;
  google: number;
  other: number;
}

/** Daily spend for the period, split into Meta, Google and everything else. */
export async function spendByDay(s: Session, from: string, to: string): Promise<SpendDay[]> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) =>
    (await tx.execute(sql`
      select d::date::text as date,
        coalesce(sum(a.spend_paise) filter (where a.platform = 'meta'), 0)::float8 as meta,
        coalesce(sum(a.spend_paise) filter (where a.platform = 'google'), 0)::float8 as google,
        coalesce(sum(a.spend_paise) filter (where a.platform not in ('meta', 'google')), 0)::float8 as other
      from generate_series(${from}::date, ${to}::date, interval '1 day') d
        left join ad_spend a on a.date = d::date and a.deleted_at is null
      group by d order by d`)) as unknown as SpendDay[],
  );
}
