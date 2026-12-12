// NPS reads: dashboard summary and the public survey lookup.
import 'server-only';
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { npsOf } from './score';

export interface NpsResponseRow {
  id: string;
  contactName: string;
  leadCode: string | null;
  score: number | null;
  comment: string | null;
  sentAt: string;
  submittedAt: string | null;
}

export interface NpsSummary {
  sent: number;
  answered: number;
  nps: number | null;
  promoters: number;
  passives: number;
  detractors: number;
  rows: NpsResponseRow[];
}

export async function npsSummary(s: Session): Promise<NpsSummary> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select f.id, c.full_name as "contactName", l.code as "leadCode", f.score, f.comment, f.created_at as "sentAt", f.submitted_at as "submittedAt"
      from feedback_responses f join contacts c on c.id = f.contact_id left join leads l on l.id = f.lead_id
      where f.kind = 'nps' and f.deleted_at is null and f.created_at > now() - interval '90 days'
      order by coalesce(f.submitted_at, f.created_at) desc limit 200`)) as unknown as NpsResponseRow[];
    const scores = rows.filter((r) => r.score != null).map((r) => r.score!);
    const n = npsOf(scores);
    return { sent: rows.length, answered: scores.length, nps: n.nps, promoters: n.promoters, passives: n.passives, detractors: n.detractors, rows: rows.map((r) => ({ ...r, sentAt: new Date(r.sentAt).toISOString(), submittedAt: r.submittedAt ? new Date(r.submittedAt).toISOString() : null })) };
  });
}

export async function publicSurvey(token: string): Promise<{ firstName: string; answered: boolean } | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const [r] = (await ownerDb().execute(sql`
    select coalesce(c.first_name, split_part(c.full_name, ' ', 1)) as "firstName", f.submitted_at is not null as answered
    from feedback_responses f join contacts c on c.id = f.contact_id where f.token = ${token} and f.deleted_at is null limit 1`)) as unknown as { firstName: string; answered: boolean }[];
  return r ?? null;
}
