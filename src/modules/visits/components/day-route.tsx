'use client';
// Day route: today's visits in order on a map, with leg distances and a warning where travel does not fit.
import * as React from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { ListingsMap, type MapPoint } from '@/components/app/map';
import type { RouteDTO } from '../types';
import { StatusPill } from './visit-card';

const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

export function DayRoute({ route }: { route: RouteDTO }) {
  const [sel, setSel] = React.useState<string | null>(null);
  const points: MapPoint[] = route.stops.flatMap((s) => {
    const p = s.listings.find((l) => l.lat != null && l.lng != null);
    return p ? [{ id: s.id, lat: p.lat!, lng: p.lng!, title: `${s.order}. ${s.contact.name}`, subtitle: p.title, label: `${s.order} · ${timeFmt.format(new Date(s.start))}`, href: `/app/visits/${s.id}` }] : [];
  });
  if (!route.stops.length) return <p className="rounded-lg border border-dashed border-neutral-200 p-8 text-center text-sm text-fg-muted">No visits on this day.</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]" data-testid="day-route">
      <ol className="space-y-2">
        {route.stops.map((s) => (
          <li key={s.id}>
            {s.legM > 0 && (
              <p className={`mb-1 flex items-center gap-1 pl-7 text-xs ${s.tight ? 'text-warning-text' : 'text-fg-muted'}`}>
                {s.tight && <AlertTriangle className="size-3" aria-hidden />}
                {km(s.legM)}, about {s.legMinutes} min{s.tight ? ', tight' : ''}
              </p>
            )}
            <Link
              href={`/app/visits/${s.id}`}
              prefetch={false}
              onPointerEnter={() => setSel(s.id)}
              className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${sel === s.id ? 'border-brand-400 bg-brand-50/40' : 'border-neutral-200 bg-white'}`}
            >
              <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-semibold text-white">{s.order}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium tabular-nums">{timeFmt.format(new Date(s.start))} · {s.contact.name}</span>
                <span className="block truncate text-xs text-fg-muted">{s.listings.map((l) => l.title ?? l.code).join(', ') || 'No property attached'}</span>
              </span>
              <StatusPill status={s.status} />
            </Link>
          </li>
        ))}
        <li className="pl-7 text-xs text-fg-muted">Total about {km(route.totalM)} from the office. Estimates assume city traffic.</li>
      </ol>
      <div className="h-[420px] overflow-hidden rounded-lg border border-neutral-200 lg:h-[560px]">
        <ListingsMap points={points} selectedId={sel} onSelect={setSel} aria-label="Map of today's visits" className="h-full w-full" />
      </div>
    </div>
  );
}
