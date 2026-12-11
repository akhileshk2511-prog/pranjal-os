// Rules-based lead score (0 to 100). Pure and unit tested; queries.ts gathers the inputs.
// Factors and maximum points: source quality 20, inventory fit 20, engagement 20, recency 15, visits 15, response 10.

export type Temperature = 'hot' | 'warm' | 'cold';

export interface ScoreInputs {
  /** lead_sources.quality_weight, 0..100. */
  sourceQuality: number;
  /** Match counts for this requirement, by band. */
  matches: { strong: number; good: number; fair: number };
  /** Activities in the last 14 days (any type, excluding system noise). */
  activities14d: number;
  /** Inbound messages or calls from the lead in the last 14 days. */
  inbound14d: number;
  /** Days since the last activity; null when there has never been one. */
  daysSinceLastActivity: number | null;
  visitsCount: number;
  /** True when the lead has been reached at least once (first_contacted_at set). */
  contacted: boolean;
  status: 'new' | 'open' | 'won' | 'lost' | 'junk' | 'dormant';
}

export interface ScoreFactor {
  factor: 'source' | 'fit' | 'engagement' | 'recency' | 'visits' | 'response' | 'status';
  points: number;
  max: number;
  reason: string;
}

export interface ScoreThresholds {
  hot: number;
  warm: number;
}

export const DEFAULT_THRESHOLDS: ScoreThresholds = { hot: 70, warm: 40 };

export interface ScoreResult {
  score: number;
  temperature: Temperature;
  factors: ScoreFactor[];
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function computeScore(i: ScoreInputs, thresholds: ScoreThresholds = DEFAULT_THRESHOLDS): ScoreResult {
  const factors: ScoreFactor[] = [];

  const q = clamp(Math.round(i.sourceQuality), 0, 100);
  const src = Math.round((q / 100) * 20);
  factors.push({
    factor: 'source',
    points: src,
    max: 20,
    reason: q >= 70 ? 'High quality source' : q >= 40 ? 'Average quality source' : 'Low quality source',
  });

  let fit = 0;
  let fitReason = 'No matching listings in inventory';
  if (i.matches.strong >= 3) [fit, fitReason] = [20, `${i.matches.strong} strong matches in inventory`];
  else if (i.matches.strong >= 1) [fit, fitReason] = [15, `${i.matches.strong} strong ${i.matches.strong === 1 ? 'match' : 'matches'} in inventory`];
  else if (i.matches.good >= 1) [fit, fitReason] = [10, `${i.matches.good} good ${i.matches.good === 1 ? 'match' : 'matches'}, no strong ones`];
  else if (i.matches.fair >= 1) [fit, fitReason] = [5, 'Only fair matches in inventory'];
  factors.push({ factor: 'fit', points: fit, max: 20, reason: fitReason });

  const eng = clamp(i.activities14d * 3, 0, 20);
  factors.push({
    factor: 'engagement',
    points: eng,
    max: 20,
    reason: i.activities14d === 0 ? 'No activity in 14 days' : `${i.activities14d} ${i.activities14d === 1 ? 'activity' : 'activities'} in 14 days`,
  });

  const d = i.daysSinceLastActivity;
  const rec = d === null ? 0 : d <= 1 ? 15 : d <= 3 ? 12 : d <= 7 ? 8 : d <= 14 ? 4 : 0;
  factors.push({
    factor: 'recency',
    points: rec,
    max: 15,
    reason: d === null ? 'Never contacted' : d < 1 ? 'Active today' : `Last activity ${Math.floor(d)} ${Math.floor(d) === 1 ? 'day' : 'days'} ago`,
  });

  const vis = i.visitsCount >= 2 ? 15 : i.visitsCount === 1 ? 10 : 0;
  factors.push({
    factor: 'visits',
    points: vis,
    max: 15,
    reason: i.visitsCount >= 2 ? `Revisit (${i.visitsCount} visits)` : i.visitsCount === 1 ? 'Site visit done' : 'No site visit yet',
  });

  const resp = i.inbound14d > 0 ? 10 : i.contacted ? 5 : 0;
  factors.push({
    factor: 'response',
    points: resp,
    max: 10,
    reason: i.inbound14d > 0 ? 'Replied or called in recently' : i.contacted ? 'Reached, no reply since' : 'Not reached yet',
  });

  let score = factors.reduce((s, f) => s + f.points, 0);
  if (i.status === 'lost' || i.status === 'junk' || i.status === 'dormant') {
    factors.push({ factor: 'status', points: -score, max: 0, reason: `Lead is ${i.status}` });
    score = 0;
  }
  score = clamp(score, 0, 100);
  return { score, temperature: temperatureFor(score, thresholds), factors };
}

export function temperatureFor(score: number, t: ScoreThresholds = DEFAULT_THRESHOLDS): Temperature {
  if (score >= t.hot) return 'hot';
  if (score >= t.warm) return 'warm';
  return 'cold';
}

/** Reads thresholds from organisations.settings.scoring, falling back to defaults when absent or invalid. */
export function thresholdsFromSettings(settings: unknown): ScoreThresholds {
  const s = (settings as { scoring?: { hot?: unknown; warm?: unknown } } | null)?.scoring;
  const hot = typeof s?.hot === 'number' ? s.hot : DEFAULT_THRESHOLDS.hot;
  const warm = typeof s?.warm === 'number' ? s.warm : DEFAULT_THRESHOLDS.warm;
  if (hot <= warm || hot > 100 || warm < 0) return DEFAULT_THRESHOLDS;
  return { hot, warm };
}
