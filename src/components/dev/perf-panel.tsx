'use client';
// Dev perf panel. Mount once in the admin shell: {process.env.NODE_ENV !== 'production' && <PerfPanel />}
// Toggle with Shift+P (outside text fields) or Ctrl/Cmd+Shift+P anywhere.
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

interface Vital {
  name: 'LCP' | 'CLS' | 'INP' | 'FCP' | 'TTFB';
  value: number;
}
interface RouteTiming {
  path: string;
  ms: number;
}
interface ServerTiming {
  kind: string;
  label: string;
  ms: number;
  at: number;
  slow: boolean;
  error?: string;
}

const BUDGET: Record<Vital['name'], number> = { LCP: 2000, CLS: 0.05, INP: 150, FCP: 1800, TTFB: 800 };

function isEditable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

function useVitals(): Vital[] {
  const [vitals, setVitals] = useState<Record<string, number>>({});
  useEffect(() => {
    const set = (name: Vital['name'], value: number) => setVitals((v) => ({ ...v, [name]: value }));
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav) set('TTFB', nav.responseStart);
    const obs: PerformanceObserver[] = [];
    const observe = (type: string, cb: (list: PerformanceObserverEntryList) => void) => {
      try {
        const o = new PerformanceObserver(cb);
        o.observe({ type, buffered: true } as PerformanceObserverInit);
        obs.push(o);
      } catch {
        /* unsupported entry type */
      }
    };
    observe('paint', (l) => l.getEntries().forEach((e) => e.name === 'first-contentful-paint' && set('FCP', e.startTime)));
    observe('largest-contentful-paint', (l) => {
      const last = l.getEntries().at(-1);
      if (last) set('LCP', last.startTime);
    });
    let cls = 0;
    observe('layout-shift', (l) => {
      for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
        if (!e.hadRecentInput) cls += e.value;
      }
      set('CLS', cls);
    });
    let inp = 0;
    observe('event', (l) => {
      for (const e of l.getEntries() as (PerformanceEntry & { interactionId?: number })[]) {
        if (e.interactionId && e.duration > inp) {
          inp = e.duration;
          set('INP', inp);
        }
      }
    });
    return () => obs.forEach((o) => o.disconnect());
  }, []);
  return (Object.entries(vitals) as [Vital['name'], number][]).map(([name, value]) => ({ name, value }));
}

function useRouteTimings(): RouteTiming[] {
  const pathname = usePathname();
  const start = useRef<number | null>(null);
  const [timings, setTimings] = useState<RouteTiming[]>([]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a');
      if (a && a.origin === location.origin) start.current = performance.now();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  useEffect(() => {
    if (start.current === null) return;
    const t0 = start.current;
    start.current = null;
    requestAnimationFrame(() =>
      setTimings((t) => [{ path: pathname, ms: performance.now() - t0 }, ...t].slice(0, 10)),
    );
  }, [pathname]);
  return timings;
}

function useServerTimings(open: boolean): ServerTiming[] {
  const [rows, setRows] = useState<ServerTiming[]>([]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch('/api/dev/perf', { cache: 'no-store' });
        if (r.ok && alive) setRows(((await r.json()) as { timings: ServerTiming[] }).timings.slice(-15).reverse());
      } catch {
        /* dev server restarting */
      }
    };
    void tick();
    const id = setInterval(tick, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [open]);
  return rows;
}

function useRealtimeLag(): number | null {
  const [lag, setLag] = useState<number | null>(null);
  useEffect(() => {
    const on = (e: Event) => setLag((e as CustomEvent<{ lag: number }>).detail.lag);
    window.addEventListener('pranjal:realtime-lag', on);
    return () => window.removeEventListener('pranjal:realtime-lag', on);
  }, []);
  return lag;
}

const fmt = (name: string, v: number) => (name === 'CLS' ? v.toFixed(3) : `${Math.round(v)} ms`);

export function PerfPanel() {
  const [open, setOpen] = useState(false);
  const vitals = useVitals();
  const routes = useRouteTimings();
  const server = useServerTimings(open);
  const lag = useRealtimeLag();

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const combo = (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p';
      const plain = e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'P' && !isEditable(e.target);
      if (combo || plain) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  if (!open) return null;
  return (
    <aside
      aria-label="Performance panel"
      className="fixed right-3 bottom-3 z-[9999] max-h-[70vh] w-[360px] overflow-auto rounded-xl border border-slate-700 bg-slate-950/95 p-3 font-mono text-[11px] text-slate-100 shadow-2xl"
    >
      <div className="mb-2 flex items-center justify-between">
        <strong className="text-xs">Perf panel</strong>
        <button type="button" onClick={() => setOpen(false)} className="rounded px-2 py-0.5 hover:bg-slate-800">
          Close
        </button>
      </div>
      <section className="mb-2">
        <h3 className="mb-1 text-slate-400">Web Vitals</h3>
        <ul className="grid grid-cols-3 gap-1">
          {vitals.map((v) => (
            <li key={v.name} className={v.value > BUDGET[v.name] ? 'text-red-400' : 'text-emerald-400'}>
              {v.name} {fmt(v.name, v.value)}
            </li>
          ))}
        </ul>
      </section>
      <section className="mb-2">
        <h3 className="mb-1 text-slate-400">Route transitions (budget 150 ms)</h3>
        {routes.length === 0 && <p className="text-slate-500">Click a link to measure</p>}
        <ul>
          {routes.map((r, i) => (
            <li key={i} className={r.ms > 150 ? 'text-red-400' : ''}>
              {Math.round(r.ms)} ms {r.path}
            </li>
          ))}
        </ul>
      </section>
      <section className="mb-2">
        <h3 className="mb-1 text-slate-400">Realtime lag</h3>
        <p className={lag !== null && lag > 2000 ? 'text-red-400' : ''}>{lag === null ? 'No events yet' : `${lag} ms`}</p>
      </section>
      <section>
        <h3 className="mb-1 text-slate-400">Server timings (query budget 50 ms)</h3>
        {server.length === 0 && <p className="text-slate-500">No timings yet</p>}
        <ul>
          {server.map((s, i) => (
            <li key={i} className={s.slow || s.error ? 'text-red-400' : ''}>
              {s.ms.toFixed(1)} ms {s.kind} {s.label}
              {s.error ? ` (error)` : ''}
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
