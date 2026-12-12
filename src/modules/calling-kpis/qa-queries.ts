// QA reads: calls waiting for review and calls already scored.
import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import type { QaScore } from './qa';

export interface QaCallRow {
  callId: string;
  startedAt: string;
  callerName: string | null;
  leadName: string | null;
  leadId: string | null;
  talkSeconds: number;
  disposition: string | null;
  hasRecording: boolean;
  scorecardId: string | null;
  total: number | null;
  reviewerName: string | null;
  scoredAt: string | null;
}

export async function qaCalls(tx: Tx, which: 'pending' | 'scored', limit = 100): Promise<QaCallRow[]> {
  const rows = await tx.execute<{
    call_id: string; started_at: string; caller_name: string | null; lead_name: string | null; lead_id: string | null; talk: number; disposition: string | null;
    has_recording: boolean; scorecard_id: string | null; total: number | null; reviewer_name: string | null; scored_at: string | null;
  }>(sql`
    select c.id as call_id, c.started_at, u.full_name as caller_name, ct.full_name as lead_name, c.lead_id, coalesce(c.talk_seconds, 0)::int as talk,
      d.label as disposition, exists (select 1 from call_recordings r where r.call_id = c.id and r.deleted_at is null) as has_recording,
      q.id as scorecard_id, q.total, ru.full_name as reviewer_name, q.created_at as scored_at
    from calls c
    left join users u on u.id = c.user_id
    left join contacts ct on ct.id = c.contact_id
    left join dispositions d on d.id = c.disposition_id
    left join lateral (select * from qa_scorecards q where q.call_id = c.id and q.deleted_at is null order by q.created_at desc limit 1) q on true
    left join users ru on ru.id = q.reviewer_id
    where c.deleted_at is null and c.answered_at is not null and coalesce(c.talk_seconds, 0) > 0
      and ${which === 'scored' ? sql`q.id is not null` : sql`q.id is null`}
    order by ${which === 'scored' ? sql`q.created_at desc` : sql`c.started_at desc`}
    limit ${limit}`);
  return rows.map((r) => ({
    callId: r.call_id,
    startedAt: new Date(r.started_at).toISOString(),
    callerName: r.caller_name,
    leadName: r.lead_name,
    leadId: r.lead_id,
    talkSeconds: Number(r.talk),
    disposition: r.disposition,
    hasRecording: r.has_recording,
    scorecardId: r.scorecard_id,
    total: r.total === null ? null : Number(r.total),
    reviewerName: r.reviewer_name,
    scoredAt: r.scored_at ? new Date(r.scored_at).toISOString() : null,
  }));
}

export interface QaCallDetail extends QaCallRow {
  notes: string | null;
  transcript: string | null;
  scores: QaScore[] | null;
  comments: string | null;
}

export async function qaCall(tx: Tx, callId: string): Promise<QaCallDetail | null> {
  const rows = await tx.execute<{
    call_id: string; started_at: string; caller_name: string | null; lead_name: string | null; lead_id: string | null; talk: number; disposition: string | null; notes: string | null;
    has_recording: boolean; transcript: string | null; scorecard_id: string | null; total: number | null; reviewer_name: string | null; scored_at: string | null; scores: QaScore[] | null; comments: string | null;
  }>(sql`
    select c.id as call_id, c.started_at, u.full_name as caller_name, ct.full_name as lead_name, c.lead_id, coalesce(c.talk_seconds, 0)::int as talk, d.label as disposition, c.notes,
      exists (select 1 from call_recordings r where r.call_id = c.id and r.deleted_at is null) as has_recording,
      (select t.text from transcripts t where t.call_id = c.id limit 1) as transcript,
      q.id as scorecard_id, q.total, ru.full_name as reviewer_name, q.created_at as scored_at, q.scores, q.comments
    from calls c
    left join users u on u.id = c.user_id
    left join contacts ct on ct.id = c.contact_id
    left join dispositions d on d.id = c.disposition_id
    left join lateral (select * from qa_scorecards q where q.call_id = c.id and q.deleted_at is null order by q.created_at desc limit 1) q on true
    left join users ru on ru.id = q.reviewer_id
    where c.id = ${callId}::uuid and c.deleted_at is null`);
  const r = rows[0];
  if (!r) return null;
  return {
    callId: r.call_id,
    startedAt: new Date(r.started_at).toISOString(),
    callerName: r.caller_name,
    leadName: r.lead_name,
    leadId: r.lead_id,
    talkSeconds: Number(r.talk),
    disposition: r.disposition,
    hasRecording: r.has_recording,
    scorecardId: r.scorecard_id,
    total: r.total === null ? null : Number(r.total),
    reviewerName: r.reviewer_name,
    scoredAt: r.scored_at ? new Date(r.scored_at).toISOString() : null,
    notes: r.notes,
    transcript: r.transcript,
    scores: r.scores,
    comments: r.comments,
  };
}
