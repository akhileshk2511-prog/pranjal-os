// Server-rendered results for /app/ask: the chips say what was understood, then listings, leads or a report.
// No client JS: the search box is a plain GET form.
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { formatINRCompact, formatRelative } from '@/lib/format';
import { ReportChartView, ReportTable } from '@/modules/reports/components/report-table';
import type { NlReportResult } from '@/modules/ai/nl-reports/service';
import type { NlSearchResult } from '../service';

export function Understood({ chips, provider, fallback, ms }: { chips: { key: string; label: string }[]; provider: string; fallback: boolean; ms?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="ask-chips">
      <span className="text-caption text-fg-muted">Understood as</span>
      {chips.length ? chips.map((c) => <Badge key={c.key} variant="brand">{c.label}</Badge>) : <span className="text-caption text-fg-muted">everything (no filters picked up)</span>}
      <span className="ml-auto text-caption text-fg-muted">
        {provider === 'mock' || fallback ? 'Offline AI (test mode)' : 'AI'}{ms != null ? `, ${ms} ms` : ''}
      </span>
    </div>
  );
}

export function SearchResults({ r }: { r: NlSearchResult }) {
  if (r.target === 'leads') {
    return (
      <section aria-label="Matching leads" className="grid gap-2" data-testid="ask-leads">
        <p className="text-ui text-fg-muted">{r.leads.length === 50 ? 'First 50 leads' : `${r.leads.length} leads`}</p>
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {r.leads.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Link href={`/app/leads/${l.code}`} className="font-medium text-fg hover:underline">{l.name}</Link>
              <span className="text-caption text-fg-muted">{l.code}</span>
              <Badge variant={l.temperature === 'hot' ? 'danger' : l.temperature === 'warm' ? 'warning' : 'neutral'}>{l.temperature}</Badge>
              {l.stageName ? <span className="text-caption text-fg-muted">{l.stageName}</span> : null}
              <span className="ml-auto text-ui">{l.budgetPaise ? `${formatINRCompact(l.budgetPaise)}${l.monthly ? '/month' : ''}` : 'No budget'}</span>
              <span className="w-28 text-right text-caption text-fg-muted">{l.lastActivityAt ? formatRelative(l.lastActivityAt) : 'No activity'}</span>
            </li>
          ))}
          {!r.leads.length ? <li className="px-4 py-6 text-ui text-fg-muted">No leads match. Try fewer words.</li> : null}
        </ul>
      </section>
    );
  }
  return (
    <section aria-label="Matching listings" className="grid gap-2" data-testid="ask-listings">
      <p className="text-ui text-fg-muted">{r.listings.length === 50 ? 'First 50 listings' : `${r.listings.length} listings`}</p>
      <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
        {r.listings.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Link href={`/app/listings?q=${l.code}`} className="font-medium text-fg hover:underline">{l.title}</Link>
            <span className="text-caption text-fg-muted">{l.code}</span>
            <span className="text-caption text-fg-muted">{l.microMarketName}</span>
            <span className="ml-auto text-ui">
              {l.rentPaiseMonthly ? `${formatINRCompact(l.rentPaiseMonthly)}/month` : l.pricePaise ? formatINRCompact(l.pricePaise) : 'Price on request'}
            </span>
          </li>
        ))}
        {!r.listings.length ? <li className="px-4 py-6 text-ui text-fg-muted">No listings match. Try fewer words.</li> : null}
      </ul>
    </section>
  );
}

export function ReportResultView({ r }: { r: NlReportResult }) {
  if (!r.result) return <p className="text-ui text-fg-muted">You do not have access to that data.</p>;
  return (
    <section aria-label={r.result.name} className="grid gap-3" data-testid="ask-report">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-h4 font-semibold">{r.result.name}</h2>
        <span className="text-caption text-fg-muted">{r.result.from} to {r.result.to}</span>
      </div>
      {r.result.chart ? <ReportChartView chart={r.result.chart} columns={r.result.columns} rows={r.result.rows} /> : null}
      <ReportTable result={r.result} />
    </section>
  );
}
