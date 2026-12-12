import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { rewardState } from './code';

export interface ReferralRow {
  id: string;
  code: string;
  referrer: string;
  referredLeadCode: string | null;
  referredName: string | null;
  referredStatus: string | null;
  reward: 'none' | 'eligible' | 'paid';
  rewardPaise: number | null;
  createdAt: string;
}

export async function listReferrals(s: Session): Promise<ReferralRow[]> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select r.id, r.code, rc.full_name as referrer, l.code as "referredLeadCode", lc.full_name as "referredName", l.status::text as "referredStatus",
        r.reward_status as "rewardStatus", r.reward_paise::float8 as "rewardPaise", r.created_at as "createdAt",
        (l.won_at is not null or exists (select 1 from bookings b where b.lead_id = l.id and b.status = 'confirmed' and b.deleted_at is null)) as closed
      from referrals r join contacts rc on rc.id = r.referrer_contact_id
        left join leads l on l.id = r.referred_lead_id left join contacts lc on lc.id = l.contact_id
      where r.deleted_at is null order by r.created_at desc limit 300`)) as unknown as (Omit<ReferralRow, 'reward'> & { rewardStatus: string; closed: boolean })[];
    return rows.map(({ rewardStatus, closed, ...r }) => ({ ...r, reward: rewardState(rewardStatus, closed), createdAt: new Date(r.createdAt).toISOString() }));
  });
}
