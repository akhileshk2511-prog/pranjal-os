'use client';
// Report catalogue with instant search. The list arrives from the server already filtered to what the person may open.
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { CATEGORIES, type ReportSummary } from '../types';

export function ReportCatalogue({ reports }: { reports: ReportSummary[] }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hit = (r: ReportSummary) => !needle || `${r.name} ${r.description} ${r.category}`.toLowerCase().includes(needle);
    return CATEGORIES.map((c) => ({ category: c, items: reports.filter((r) => r.category === c && hit(r)) })).filter((g) => g.items.length);
  }, [q, reports]);
  return (
    <div className="grid gap-6">
      <Input type="search" placeholder={`Search ${reports.length} reports`} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-md" aria-label="Search reports" data-testid="report-search" />
      {groups.length === 0 ? <p className="text-ui text-fg-muted">No report matches that search.</p> : null}
      {groups.map((g) => (
        <section key={g.category} className="grid gap-2" aria-labelledby={`cat-${g.category}`}>
          <h2 id={`cat-${g.category}`} className="font-display text-h4 font-semibold">{g.category}</h2>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {g.items.map((r) => (
              <li key={r.key}>
                <Link href={`/app/reports/${r.key}`} className="block h-full rounded-md border border-border bg-surface p-3 shadow-xs transition-colors hover:border-primary" data-testid="report-card" data-key={r.key}>
                  <span className="block font-medium text-fg">{r.name}</span>
                  <span className="mt-0.5 block text-caption text-fg-muted">{r.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
