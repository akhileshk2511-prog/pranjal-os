// Scheduled publishing: flips due scheduled posts to published. Runs on the reminder.tick worker loop.
// Visitors already see a due post within a minute (public reads treat a passed schedule as live); this keeps
// the admin list and published dates tidy.
import 'server-only';
import { sql } from 'drizzle-orm';
import { ownerDb } from '@/db/client';

export async function publishDuePosts(now: Date = new Date()): Promise<number> {
  const rows = await ownerDb().execute(sql`
    update posts set status = 'published', published_at = coalesce(published_at, scheduled_at), scheduled_at = null, updated_at = now()
    where status = 'scheduled' and scheduled_at <= ${now.toISOString()}::timestamptz and deleted_at is null
    returning id`);
  return (rows as unknown as unknown[]).length;
}
