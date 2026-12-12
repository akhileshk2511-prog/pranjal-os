'use client';
// Live wallboard for managers: who is on a call, queue progress, leaderboard, team today vs target.
// Refreshes on floor events (realtime) with a 250 ms debounce, plus a slow safety poll.
import * as React from 'react';
import { Phone, PhoneCall } from 'lucide-react';
import { useRealtime } from '@/lib/realtime/client';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fetchFloor } from '../actions';
import { formatDuration } from '../service';
import type { FloorSnapshot } from '../types';
import { CountUp } from './count-up';

/** Wall clock for live durations. Null until mounted so server and client render the same HTML. */
function useNow(ms = 1000): number | null {
  const [now, setNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [ms]);
  return now;
}

export function Wallboard({ initial, orgId }: { initial: FloorSnapshot; orgId: string }) {
  const [snap, setSnap] = React.useState(initial);
  const [live, setLive] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = React.useRef(false);
  const again = React.useRef(false);
  const now = useNow();

  const refresh = React.useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    do {
      again.current = false;
      const r = await fetchFloor({});
      if (r.ok) setSnap(r.data);
    } while (again.current);
    busy.current = false;
  }, []);

  useRealtime(`org:${orgId}:calls`, () => {
    setLive(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void refresh(), 250);
  });
  React.useEffect(() => {
    const t = setInterval(() => void refresh(), 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  const team = snap.floor.reduce(
    (a, f) => ({ dials: a.dials + f.kpis.dials, connects: a.connects + f.kpis.connects, talk: a.talk + f.kpis.talkSeconds, visits: a.visits + f.kpis.visits }),
    { dials: 0, connects: 0, talk: 0, visits: 0 },
  );
  const teamTarget = snap.floor.reduce(
    (a, f) => {
      for (const t of f.targets) a[t.metric] += t.target;
      return a;
    },
    { dials: 0, connects: 0, talkMinutes: 0, visits: 0 },
  );
  const onCall = snap.floor.filter((f) => f.onCallSince);
  const tiles = [
    { k: 'dials', label: 'Dials', v: team.dials, t: teamTarget.dials },
    { k: 'connects', label: 'Connects', v: team.connects, t: teamTarget.connects },
    { k: 'talk', label: 'Talk minutes', v: Math.floor(team.talk / 60), t: teamTarget.talkMinutes },
    { k: 'visits', label: 'Visits booked', v: team.visits, t: teamTarget.visits },
  ];

  return (
    <div className="flex flex-col gap-4 px-4 pb-8 md:px-6" data-testid="wallboard">
      <p className="flex items-center gap-2 text-caption text-fg-muted">
        <span className={cn('size-2 rounded-full', live ? 'bg-success' : 'bg-neutral-300')} aria-hidden />
        {live ? 'Live' : 'Waiting for activity'} · updated {formatTime(snap.at)}
      </p>

      <section aria-label="Team today vs target" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.k} className="rounded-md border border-border bg-surface p-4">
            <p className="text-ui text-fg-muted">{t.label}</p>
            <p className="text-h1 font-semibold tabular-nums">
              <CountUp value={t.v} className="" />
              <span className="text-h4 font-normal text-fg-muted"> / {t.t.toLocaleString('en-IN')}</span>
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-surface-raised">
              <div className="h-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${t.t ? Math.min(100, Math.round((t.v / t.t) * 100)) : 0}%` }} />
            </div>
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-label="On the floor" className="rounded-md border border-border bg-surface p-4">
          <h2 className="mb-3 text-h4 font-semibold">
            On a call <span className="tabular-nums text-fg-muted" data-testid="on-call-count">{onCall.length}</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {snap.floor.map((f) => (
              <li key={f.userId} className="flex items-center justify-between gap-2 text-ui" data-testid="floor-person">
                <span className="flex min-w-0 items-center gap-2">
                  {f.onCallSince ? <PhoneCall className="size-4 shrink-0 text-success" aria-label="On a call" /> : <Phone className="size-4 shrink-0 text-fg-muted" aria-label="Not on a call" />}
                  <span className="truncate">{f.name}</span>
                </span>
                <span className="shrink-0 text-fg-muted tabular-nums">
                  {f.onCallSince ? `${f.onCallWith ?? ''}${now ? ` · ${formatDuration(Math.max(0, Math.floor((now - new Date(f.onCallSince).getTime()) / 1000)))}` : ''}` : `${f.kpis.dials} dials`}
                </span>
              </li>
            ))}
            {snap.floor.length === 0 ? <li className="text-ui text-fg-muted">Nobody is calling yet today.</li> : null}
          </ul>
        </section>

        <section aria-label="Queue progress" className="rounded-md border border-border bg-surface p-4">
          <h2 className="mb-3 text-h4 font-semibold">Queues</h2>
          <ul className="flex flex-col gap-3">
            {snap.queues.map((q) => {
              const pct = q.total ? Math.round((q.done / q.total) * 100) : 0;
              return (
                <li key={q.id} data-testid="wallboard-queue" data-queue={q.name}>
                  <div className="flex justify-between gap-2 text-ui">
                    <span className="truncate">{q.name}</span>
                    <span className="tabular-nums text-fg-muted" data-testid="wallboard-queue-progress">
                      {q.done}/{q.total}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-surface-raised">
                    <div className="h-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
            {snap.queues.length === 0 ? <li className="text-ui text-fg-muted">No active queues.</li> : null}
          </ul>
        </section>

        <section aria-label="Leaderboard" className="rounded-md border border-border bg-surface p-4">
          <h2 className="mb-3 text-h4 font-semibold">Leaderboard</h2>
          <table className="w-full text-ui">
            <thead>
              <tr className="text-left text-caption text-fg-muted">
                <th className="pb-1 font-normal">#</th>
                <th className="pb-1 font-normal">Caller</th>
                <th className="pb-1 text-right font-normal">Dials</th>
                <th className="pb-1 text-right font-normal">Connects</th>
                <th className="pb-1 text-right font-normal">Talk</th>
              </tr>
            </thead>
            <tbody>
              {snap.board.map((b) => (
                <tr key={b.userId} className="border-t border-border" data-testid="leader-row">
                  <td className="py-1 tabular-nums">{b.rank}</td>
                  <td className="py-1">
                    {b.name}
                    {b.streak > 1 ? <span className="ml-1 text-caption text-warning-text">{b.streak}d streak</span> : null}
                  </td>
                  <td className="py-1 text-right tabular-nums">
                    <CountUp value={b.dials} />
                  </td>
                  <td className="py-1 text-right tabular-nums">
                    <CountUp value={b.connects} />
                  </td>
                  <td className="py-1 text-right tabular-nums">{formatDuration(b.talkSeconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {snap.board.length === 0 ? <p className="text-ui text-fg-muted">No calls yet today.</p> : null}
        </section>
      </div>
    </div>
  );
}
