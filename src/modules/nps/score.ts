// Net Promoter Score: % promoters (9-10) minus % detractors (0-6).
export type NpsBucket = 'promoter' | 'passive' | 'detractor';

export function bucketOf(score: number): NpsBucket {
  return score >= 9 ? 'promoter' : score >= 7 ? 'passive' : 'detractor';
}

export function npsOf(scores: number[]): { responses: number; promoters: number; passives: number; detractors: number; nps: number | null } {
  const r = { responses: scores.length, promoters: 0, passives: 0, detractors: 0 };
  for (const s of scores) r[`${bucketOf(s)}s` as 'promoters' | 'passives' | 'detractors']++;
  return { ...r, nps: scores.length ? Math.round(((r.promoters - r.detractors) / scores.length) * 100) : null };
}
