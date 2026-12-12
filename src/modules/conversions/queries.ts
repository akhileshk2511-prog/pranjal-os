import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';

export interface ConversionRow {
  id: string;
  platform: 'meta' | 'google';
  eventName: string;
  leadCode: string;
  leadId: string;
  valuePaise: number | null;
  eventTime: string;
  externalEventId: string;
  status: 'pending' | 'sent' | 'failed' | 'skipped_no_consent';
  sentAt: string | null;
  error: string | null;
  mode: string | null;
}

export interface ConversionStats {
  sent: number;
  pending: number;
  failed: number;
  skipped: number;
}

export async function listConversions(s: Session, status?: string): Promise<{ rows: ConversionRow[]; stats: ConversionStats }> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const filter = status && ['pending', 'sent', 'failed', 'skipped_no_consent'].includes(status) ? sql`and e.status = ${status}` : sql``;
    const rows = (await tx.execute(sql`
      select e.id, e.platform, e.event_name as "eventName", l.code as "leadCode", l.id as "leadId", e.value_paise::float8 as "valuePaise",
        e.event_time as "eventTime", e.external_event_id as "externalEventId", e.status, e.sent_at as "sentAt", e.error, e.payload #>> '{_delivery,mode}' as mode
      from conversion_events e join leads l on l.id = e.lead_id
      where e.deleted_at is null ${filter} order by e.created_at desc limit 200`)) as unknown as ConversionRow[];
    const [st] = (await tx.execute(sql`
      select count(*) filter (where status = 'sent')::int as sent, count(*) filter (where status = 'pending')::int as pending,
        count(*) filter (where status = 'failed')::int as failed, count(*) filter (where status = 'skipped_no_consent')::int as skipped
      from conversion_events where deleted_at is null and created_at > now() - interval '30 days'`)) as unknown as ConversionStats[];
    const iso = (v: string | null) => (v ? new Date(v).toISOString() : null);
    return { rows: rows.map((r) => ({ ...r, eventTime: new Date(r.eventTime).toISOString(), sentAt: iso(r.sentAt) })), stats: st! };
  });
}
