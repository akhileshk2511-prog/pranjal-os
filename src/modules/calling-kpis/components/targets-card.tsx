// Today vs target for one caller: progress bars, streak and badges. Pure display (server or client).
import { Award, Flame } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CallerToday } from '../types';

const LABEL = { dials: 'Dials', connects: 'Connects', talkMinutes: 'Talk minutes', visits: 'Visits booked' } as const;

export function TargetsCard({ me, className }: { me: CallerToday; className?: string }) {
  const earned = me.badges.filter((b) => b.earned);
  return (
    <section aria-label="Today vs target" className={cn('rounded-md border border-border bg-surface p-4', className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-h4 font-semibold">Today vs target</h2>
        <span className="flex items-center gap-1 text-ui" title="Days in a row at your dial target (Sundays skipped)">
          <Flame className={cn('size-4', me.streak > 0 ? 'text-warning' : 'text-fg-muted')} aria-hidden />
          <span className="tabular-nums">{me.streak}</span> day streak
        </span>
      </div>
      <ul className="flex flex-col gap-3">
        {me.targets.map((t) => (
          <li key={t.metric}>
            <div className="flex justify-between text-ui">
              <span>{LABEL[t.metric]}</span>
              <span className="tabular-nums text-fg-muted">
                {t.actual}/{t.target}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-surface-raised" role="progressbar" aria-label={LABEL[t.metric]} aria-valuemin={0} aria-valuemax={t.target} aria-valuenow={t.actual}>
              <div className={cn('h-full', t.met ? 'bg-success' : 'bg-primary')} style={{ width: `${t.percent}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {me.badges.map((b) => (
          <span
            key={b.key}
            className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-caption', b.earned ? 'border-transparent bg-success/10 text-success-text' : 'border-border text-fg-muted opacity-60')}
            title={b.earned ? 'Earned today' : 'Not yet'}
          >
            <Award className="size-3" aria-hidden /> {b.label}
          </span>
        ))}
      </div>
      {earned.length === 0 ? <p className="mt-2 text-caption text-fg-muted">Badges light up as you hit them today.</p> : null}
    </section>
  );
}
