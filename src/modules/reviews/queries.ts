// Client feedback in one place: NPS answers, visit feedback and Google review requests.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { npsOf } from '@/modules/nps/score';
import { npsByMonth } from './rules';

export interface PromoterRow {
  id: string;
  contactName: string;
  leadCode: string | null;
  score: number;
  comment: string | null;
  submittedAt: string;
  reviewRequestedAt: string | null;
}

export interface FeedbackComment {
  id: string;
  source: 'nps' | 'visit';
  contactName: string;
  leadCode: string | null;
  score: number | null;
  text: string;
  at: string;
}

export interface ReviewsOverview {
  nps: number | null;
  answered: number;
  promoters: number;
  detractors: number;
  visitInterestAvg: number | null;
  visitFeedbackCount: number;
  reviewRequests: number;
  googleReviewUrl: string | null;
  trend: { month: string; nps: number; responses: number }[];
  promotersToAsk: PromoterRow[];
  comments: FeedbackComment[];
}

export async function reviewsOverview(s: Session): Promise<ReviewsOverview> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const answered = (await tx.execute(sql`
      select f.score, to_char(f.submitted_at at time zone 'Asia/Kolkata', 'YYYY-MM') as month, f.submitted_at > now() - interval '90 days' as recent
      from feedback_responses f
      where f.kind = 'nps' and f.deleted_at is null and f.score is not null and f.submitted_at > now() - interval '12 months'`)) as unknown as { score: number; month: string; recent: boolean }[];
    const recent = answered.filter((r) => r.recent).map((r) => r.score);
    const n = npsOf(recent);
    const [visit] = (await tx.execute(sql`
      select count(*)::int as n, avg(vf.interest_level)::float as avg
      from visit_feedback vf where vf.deleted_at is null and vf.created_at > now() - interval '90 days'`)) as unknown as { n: number; avg: number | null }[];
    const [req] = (await tx.execute(sql`
      select count(*)::int as n from feedback_responses where kind = 'nps' and deleted_at is null and answers ? 'reviewRequestedAt'`)) as unknown as { n: number }[];
    const [org] = (await tx.execute(sql`
      select settings #>> '{reviews,googleReviewUrl}' as url from organisations where id = ${s.orgId}`)) as unknown as { url: string | null }[];
    const promoters = (await tx.execute(sql`
      select f.id, c.full_name as "contactName", l.code as "leadCode", f.score, f.comment, f.submitted_at as "submittedAt",
        f.answers ->> 'reviewRequestedAt' as "reviewRequestedAt"
      from feedback_responses f join contacts c on c.id = f.contact_id left join leads l on l.id = f.lead_id
      where f.kind = 'nps' and f.deleted_at is null and f.score >= 9 and f.submitted_at is not null
      order by (f.answers ? 'reviewRequestedAt'), f.submitted_at desc limit 50`)) as unknown as (Omit<PromoterRow, 'submittedAt'> & { submittedAt: Date })[];
    const npsComments = (await tx.execute(sql`
      select f.id, c.full_name as "contactName", l.code as "leadCode", f.score, f.comment as text, f.submitted_at as at
      from feedback_responses f join contacts c on c.id = f.contact_id left join leads l on l.id = f.lead_id
      where f.kind = 'nps' and f.deleted_at is null and f.comment is not null and length(trim(f.comment)) > 0
      order by f.submitted_at desc nulls last limit 20`)) as unknown as { id: string; contactName: string; leadCode: string | null; score: number | null; text: string; at: Date }[];
    const visitComments = (await tx.execute(sql`
      select vf.id, c.full_name as "contactName", l.code as "leadCode", vf.interest_level as score,
        concat_ws('. ', nullif(trim(vf.liked), ''), nullif(trim(vf.disliked), ''), nullif(trim(vf.comments), '')) as text, vf.created_at as at
      from visit_feedback vf join visits v on v.id = vf.visit_id join contacts c on c.id = v.contact_id left join leads l on l.id = v.lead_id
      where vf.deleted_at is null and coalesce(nullif(trim(vf.liked), ''), nullif(trim(vf.disliked), ''), nullif(trim(vf.comments), '')) is not null
      order by vf.created_at desc limit 20`)) as unknown as { id: string; contactName: string; leadCode: string | null; score: number | null; text: string; at: Date }[];
    const comments: FeedbackComment[] = [
      ...npsComments.map((c) => ({ ...c, source: 'nps' as const, at: new Date(c.at).toISOString() })),
      ...visitComments.map((c) => ({ ...c, source: 'visit' as const, at: new Date(c.at).toISOString() })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 30);
    return {
      nps: n.nps,
      answered: n.responses,
      promoters: n.promoters,
      detractors: n.detractors,
      visitInterestAvg: visit?.avg == null ? null : Math.round(visit.avg * 10) / 10,
      visitFeedbackCount: visit?.n ?? 0,
      reviewRequests: req?.n ?? 0,
      googleReviewUrl: org?.url ?? null,
      trend: npsByMonth(answered.map((r) => ({ month: r.month, score: r.score }))),
      promotersToAsk: promoters.map((p) => ({ ...p, submittedAt: new Date(p.submittedAt).toISOString() })),
      comments,
    };
  });
}
