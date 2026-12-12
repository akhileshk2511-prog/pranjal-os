'use client';
// Agenda: visits grouped by IST day. Rows open the visit; the panel shows check-in and feedback.
import * as React from 'react';
import Link from 'next/link';
import { MapPin } from 'lucide-react';
import type { VisitDTO } from '../types';
import { StatusPill } from './visit-card';

const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });

export function VisitsAgenda({ visits, showAgent, empty }: { visits: VisitDTO[]; showAgent: boolean; empty: string }) {
  const groups = React.useMemo(() => {
    const m = new Map<string, VisitDTO[]>();
    for (const v of visits) {
      const k = dayKey.format(new Date(v.start));
      m.set(k, [...(m.get(k) ?? []), v]);
    }
    return [...m.entries()];
  }, [visits]);
  if (!visits.length) return <p className="rounded-lg border border-dashed border-neutral-200 p-8 text-center text-sm text-fg-muted">{empty}</p>;
  return (
    <div className="space-y-6" data-testid="visits-agenda">
      {groups.map(([k, list]) => (
        <section key={k} aria-label={dayFmt.format(new Date(list[0]!.start))}>
          <h2 className="mb-2 text-sm font-semibold text-fg-muted">{dayFmt.format(new Date(list[0]!.start))}</h2>
          <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 bg-white">
            {list.map((v) => (
              <li key={v.id}>
                <Link href={`/app/visits/${v.id}`} prefetch={false} className="flex items-center gap-3 px-3 py-2.5 hover:bg-neutral-50 focus-visible:bg-neutral-50 focus-visible:outline-none">
                  <span className="w-16 shrink-0 text-sm font-medium tabular-nums">{timeFmt.format(new Date(v.start))}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{v.contact.name}{showAgent ? <span className="text-fg-muted"> · {v.agent.name}</span> : null}</span>
                    <span className="flex items-center gap-1 truncate text-xs text-fg-muted">
                      <MapPin className="size-3 shrink-0" aria-hidden />
                      {v.listings.length ? v.listings.map((l) => l.title ?? l.code).join(', ') : 'No property attached'}
                    </span>
                  </span>
                  <StatusPill status={v.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
