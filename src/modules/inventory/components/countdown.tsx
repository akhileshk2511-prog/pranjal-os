'use client';
// One shared 1 s ticker for every countdown on the page, so 500 cells never mean 500 timers.
import * as React from 'react';
import { formatCountdown } from '../service';

let skewMs = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let tick = 0;

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!timer) {
    timer = setInterval(() => {
      tick++;
      for (const l of listeners) l();
    }, 1000);
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Set once from the server snapshot time so countdowns match the server clock. */
export function setServerTime(serverIso: string) {
  skewMs = new Date(serverIso).getTime() - Date.now();
}

export function serverNow(): Date {
  return new Date(Date.now() + skewMs);
}

export function useTick(): number {
  return React.useSyncExternalStore(subscribe, () => tick, () => 0);
}

export function Countdown({ until, onDone, className }: { until: string; onDone?: () => void; className?: string }) {
  useTick();
  const left = new Date(until).getTime() - serverNow().getTime();
  const done = React.useRef(false);
  React.useEffect(() => {
    if (left <= 0 && !done.current) {
      done.current = true;
      onDone?.();
    }
  }, [left, onDone]);
  return (
    <span className={className} suppressHydrationWarning>
      {formatCountdown(left)}
    </span>
  );
}
