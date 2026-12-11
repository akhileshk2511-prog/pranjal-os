// Gathers score inputs in one query, computes, stores in lead_scores and updates leads.score/temperature.
import 'server-only';
import { eq, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { leads, leadScores } from '@/db/schema';
import { computeScore, thresholdsFromSettings, type ScoreResult } from './service';

interface InputRow extends Record<string, unknown> {
  status: 'new' | 'open' | 'won' | 'lost' | 'junk' | 'dormant';
  quality: number | null;
  strong: number;
  good: number;
  fair: number;
  acts: number;
  inbound: number;
  days_since: number | null;
  visits_count: number;
  contacted: boolean;
  settings: unknown;
  score: number;
  temperature: 'hot' | 'warm' | 'cold';
}

export async function recomputeLeadScore(tx: Tx, orgId: string, leadId: string): Promise<(ScoreResult & { changed: boolean }) | null> {
  const res = await tx.execute<InputRow>(sql`
    select l.status, s.quality_weight as quality, l.visits_count, l.first_contacted_at is not null as contacted,
      l.score, l.temperature, o.settings,
      coalesce(m.strong, 0)::int as strong, coalesce(m.good, 0)::int as good, coalesce(m.fair, 0)::int as fair,
      (select count(*)::int from activities a where a.lead_id = l.id and a.deleted_at is null
        and a.type not in ('system','field_change','assignment','ai') and a.occurred_at > now() - interval '14 days') as acts,
      (select count(*)::int from activities a where a.lead_id = l.id and a.deleted_at is null
        and a.type in ('call','whatsapp','sms','email','instagram','enquiry') and a.meta->>'direction' = 'inbound'
        and a.occurred_at > now() - interval '14 days') as inbound,
      extract(epoch from (now() - (select max(a.occurred_at) from activities a where a.lead_id = l.id and a.deleted_at is null
        and a.type not in ('system','field_change','assignment','ai')))) / 86400.0 as days_since
    from leads l
    join organisations o on o.id = l.organisation_id
    left join lead_sources s on s.id = l.source_id
    left join lateral (
      select count(*) filter (where band = 'strong') as strong, count(*) filter (where band = 'good') as good,
             count(*) filter (where band = 'fair') as fair
      from matches mt where mt.lead_id = l.id and mt.deleted_at is null and mt.status <> 'dismissed'
    ) m on true
    where l.id = ${leadId} and l.organisation_id = ${orgId}`);
  const r = (res as unknown as InputRow[])[0];
  if (!r) return null;
  const result = computeScore(
    {
      sourceQuality: r.quality ?? 50,
      matches: { strong: r.strong, good: r.good, fair: r.fair },
      activities14d: r.acts,
      inbound14d: r.inbound,
      daysSinceLastActivity: r.days_since === null ? null : Number(r.days_since),
      visitsCount: r.visits_count,
      contacted: r.contacted,
      status: r.status,
    },
    thresholdsFromSettings(r.settings),
  );
  const changed = result.score !== r.score || result.temperature !== r.temperature;
  await tx.insert(leadScores).values({
    organisationId: orgId,
    leadId,
    kind: 'rules',
    score: result.score,
    breakdown: result.factors.map((f) => ({ factor: f.factor, points: f.points, reason: f.reason })),
  });
  if (changed) {
    await tx.update(leads).set({ score: result.score, temperature: result.temperature }).where(eq(leads.id, leadId));
  }
  return { ...result, changed };
}

/** Latest stored breakdown for display. */
export async function latestScore(tx: Tx, leadId: string): Promise<{ score: number; factors: { factor: string; points: number; reason: string }[]; at: string } | null> {
  const [row] = await tx
    .select({ score: leadScores.score, breakdown: leadScores.breakdown, at: leadScores.createdAt })
    .from(leadScores)
    .where(sql`${leadScores.leadId} = ${leadId} and ${leadScores.kind} = 'rules'`)
    .orderBy(sql`${leadScores.createdAt} desc`)
    .limit(1);
  return row ? { score: row.score, factors: row.breakdown, at: row.at.toISOString() } : null;
}

