// Pure KPI maths for callers. Inputs are plain rows so the same code runs on queries, tests and the wallboard.
export interface CallFact {
  userId: string;
  startedAt: Date;
  answered: boolean;
  talkSeconds: number;
  /** Seconds from dial to hang-up (ring + talk). */
  durationSeconds: number;
  /** Wrap-up seconds spent on the outcome form after the call. */
  wrapSeconds?: number;
  dispositionCategory: string | null;
  /** Seconds between lead creation and this call, when it was the first call on the lead. */
  firstContactSeconds?: number | null;
  ledToVisit?: boolean;
}

export interface CallbackFact {
  userId: string;
  dueAt: Date;
  /** When the callback call was actually made (null if not yet). */
  calledAt: Date | null;
}

export interface CallerKpis {
  userId: string;
  dials: number;
  connects: number;
  connectRate: number; // percent
  talkSeconds: number;
  avgHandleSeconds: number; // talk + wrap on connected calls
  avgFirstContactSeconds: number | null;
  callbacksDue: number;
  callbacksKept: number;
  visits: number;
  conversionRate: number; // visits per connect, percent
}

const KEEP_WINDOW_MS = 30 * 60_000; // a callback is "kept" when made within 30 minutes of the due time (or earlier)

export function computeKpis(userId: string, calls: CallFact[], callbacks: CallbackFact[] = []): CallerKpis {
  const mine = calls.filter((c) => c.userId === userId);
  const connected = mine.filter((c) => c.answered);
  const talk = connected.reduce((a, c) => a + c.talkSeconds, 0);
  const handle = connected.reduce((a, c) => a + c.talkSeconds + (c.wrapSeconds ?? 0), 0);
  const fc = mine.map((c) => c.firstContactSeconds).filter((x): x is number => typeof x === 'number' && x >= 0);
  const cbs = callbacks.filter((c) => c.userId === userId);
  const kept = cbs.filter((c) => c.calledAt && c.calledAt.getTime() <= c.dueAt.getTime() + KEEP_WINDOW_MS).length;
  const visits = mine.filter((c) => c.ledToVisit).length;
  return {
    userId,
    dials: mine.length,
    connects: connected.length,
    connectRate: mine.length ? Math.round((connected.length / mine.length) * 100) : 0,
    talkSeconds: talk,
    avgHandleSeconds: connected.length ? Math.round(handle / connected.length) : 0,
    avgFirstContactSeconds: fc.length ? Math.round(fc.reduce((a, b) => a + b, 0) / fc.length) : null,
    callbacksDue: cbs.length,
    callbacksKept: kept,
    visits,
    conversionRate: connected.length ? Math.round((visits / connected.length) * 100) : 0,
  };
}

/** Ranking for leaderboards: connects first, then talk time, then dials. */
export function rankCallers(k: CallerKpis[]): (CallerKpis & { rank: number })[] {
  return [...k]
    .sort((a, b) => b.connects - a.connects || b.talkSeconds - a.talkSeconds || b.dials - a.dials)
    .map((x, i) => ({ ...x, rank: i + 1 }));
}

export interface TargetProgress {
  metric: 'dials' | 'connects' | 'talkMinutes' | 'visits';
  target: number;
  actual: number;
  percent: number; // 0..100 (capped)
  met: boolean;
}

export function targetProgress(k: CallerKpis, targets: Partial<Record<TargetProgress['metric'], number>>): TargetProgress[] {
  const actual: Record<TargetProgress['metric'], number> = {
    dials: k.dials,
    connects: k.connects,
    talkMinutes: Math.floor(k.talkSeconds / 60),
    visits: k.visits,
  };
  return (Object.entries(targets) as [TargetProgress['metric'], number][])
    .filter(([, t]) => t > 0)
    .map(([metric, target]) => ({
      metric,
      target,
      actual: actual[metric],
      percent: Math.min(100, Math.round((actual[metric] / target) * 100)),
      met: actual[metric] >= target,
    }));
}

/**
 * Streak: consecutive working days (Mon to Sat, IST) up to today where the dial target was met.
 * `daily` maps IST date (YYYY-MM-DD) to dials. Today counts only if already met (an unfinished today does not break it).
 */
export function streakDays(daily: Record<string, number>, dialTarget: number, today: Date): number {
  if (dialTarget <= 0) return 0;
  const IST = 330 * 60_000;
  let d = new Date(today.getTime() + IST);
  const key = (x: Date) => x.toISOString().slice(0, 10);
  let streak = 0;
  // Today: count if met, otherwise start from yesterday.
  if ((daily[key(d)] ?? 0) >= dialTarget) streak++;
  for (let i = 0; i < 366; i++) {
    d = new Date(d.getTime() - 86_400_000);
    if (d.getUTCDay() === 0) continue; // Sunday off
    if ((daily[key(d)] ?? 0) >= dialTarget) streak++;
    else break;
  }
  return streak;
}

export interface Badge {
  key: string;
  label: string;
  earned: boolean;
}

export function badgesFor(k: CallerKpis, streak: number): Badge[] {
  return [
    { key: 'first_connect', label: 'First connect of the day', earned: k.connects >= 1 },
    { key: 'fifty_dials', label: '50 dials', earned: k.dials >= 50 },
    { key: 'hour_talk', label: '1 hour talk time', earned: k.talkSeconds >= 3600 },
    { key: 'visit_setter', label: 'Booked a site visit', earned: k.visits >= 1 },
    { key: 'callbacks_kept', label: 'All callbacks kept', earned: k.callbacksDue > 0 && k.callbacksKept === k.callbacksDue },
    { key: 'streak_5', label: '5 day streak', earned: streak >= 5 },
  ];
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}
