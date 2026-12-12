// Daily retention (runs from digest.daily) and minute housekeeping (from reminder.tick).
// Retention: contacts with no activity for RETENTION_MONTHS (default 36) and no booking, lease or ownership are
// anonymised only when RETENTION_AUTO_ERASE=true; otherwise they are counted so a director can review them.
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { purgeExpired } from '@/lib/security/rate-limit-store';
import { anonymiseContact, retentionMonths, staleContactIds } from './service';

export interface RetentionResult {
  orgId: string;
  stale: number;
  erased: number;
}

export async function retentionDaily(env: NodeJS.ProcessEnv = process.env): Promise<RetentionResult[]> {
  const owner = ownerDb();
  const orgs = (await owner.execute(sql`select id from organisations where deleted_at is null`)) as unknown as { id: string }[];
  const months = retentionMonths(env);
  const auto = env.RETENTION_AUTO_ERASE === 'true';
  const out: RetentionResult[] = [];
  for (const { id: orgId } of orgs) {
    const r = await withOrg({ orgId, userId: null }, async (tx) => {
      const ids = await staleContactIds(tx, months);
      let erased = 0;
      if (auto) for (const id of ids) erased += (await anonymiseContact(tx, orgId, id, null)).contacts ?? 0;
      return { orgId, stale: ids.length, erased };
    });
    out.push(r);
  }
  // Login artefacts we no longer need: expired or revoked sessions after 90 days, used or expired codes after a day.
  await owner.execute(sql`delete from user_sessions where coalesce(revoked_at, expires_at) < now() - interval '90 days'`);
  await owner.execute(sql`delete from otp_challenges where expires_at < now() - interval '1 day'`);
  return out;
}

/** Minute tick: drop expired rate limit windows. */
export async function securityTick(): Promise<void> {
  await purgeExpired().catch(() => 0);
}
