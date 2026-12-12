// Daily rollups (migration 0006_m14c_rollups): one materialised view of per-day facts by organisation, metric, user
// and source, read through the org-filtered view rollup_daily. Dashboards and reports read it instead of scanning
// leads, calls and visits on every page load.
import 'server-only';
import { sql } from 'drizzle-orm';
import { ownerDb, type Tx } from '@/db/client';

export { ROLLUP_METRICS, type RollupMetric } from './metrics';

/** Refresh if the data is older than maxAgeSeconds. Runs as the caller (app_user may call it: SECURITY DEFINER). */
export async function ensureFresh(tx: Tx, maxAgeSeconds: number): Promise<string | null> {
  const rows = await tx.execute<{ at: string | null }>(sql`select refresh_rollups(${maxAgeSeconds}::int)::text as at`);
  return rows[0]?.at ?? null;
}

export async function refreshedAt(tx: Tx): Promise<string | null> {
  const rows = await tx.execute<{ at: string }>(sql`select refreshed_at::text as at from rollup_state where name = 'rollup_daily'`);
  return rows[0]?.at ?? null;
}

/** Worker: called from reminder.tick every minute. Refreshes when the data is more than ~a minute old. */
export async function rollupsTick(maxAgeSeconds = 55): Promise<string | null> {
  const rows = await ownerDb().execute<{ at: string | null }>(sql`select refresh_rollups(${maxAgeSeconds}::int)::text as at`);
  return rows[0]?.at ?? null;
}
