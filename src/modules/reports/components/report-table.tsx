// Report table and chart. No hooks and no server imports, so the report pages render it on the server (zero JS)
// and the builder renders the same markup for its preview.
import { formatINRCompact } from '@/lib/format';
import { cn } from '@/lib/utils';
import { formatCell, type ReportChart, type ReportColumn, type ReportResult, type ReportRow } from '../types';

const numeric = (c: ReportColumn) => c.kind !== 'text' && c.kind !== 'date';

export function ReportTable({ result }: { result: Pick<ReportResult, 'columns' | 'rows' | 'totals' | 'truncated'> }) {
  const { columns, rows, totals } = result;
  if (!rows.length) {
    return <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted" data-testid="report-empty">No data for this period and filters.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full text-ui" data-testid="report-table">
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-border">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn('px-3 py-2 font-medium whitespace-nowrap text-fg-muted', numeric(c) ? 'text-right' : 'text-left')}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border/60 last:border-0 hover:bg-neutral-50 dark:hover:bg-surface-raised" data-testid="report-row">
              {columns.map((c, j) => (
                <td key={c.key} className={cn('px-3 py-2 whitespace-nowrap', numeric(c) ? 'tnum text-right' : 'text-left', j === 0 && 'font-medium')}>
                  {formatCell(c.kind, r[c.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {totals ? (
          <tfoot>
            <tr className="border-t-2 border-border font-semibold" data-testid="report-totals">
              {columns.map((c) => (
                <td key={c.key} className={cn('px-3 py-2 whitespace-nowrap', numeric(c) ? 'tnum text-right' : 'text-left')}>
                  {totals[c.key] === null || totals[c.key] === undefined ? '' : formatCell(c.kind, totals[c.key])}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
      {result.truncated ? <p className="px-3 py-2 text-caption text-fg-muted">Showing the first 5,000 rows. Export or narrow the filters for the rest.</p> : null}
    </div>
  );
}

const SERIES = ['var(--color-chart-1)', 'var(--color-chart-2)'];

function short(c: ReportColumn, v: unknown): string {
  if (c.kind === 'money') return formatINRCompact(Number(v) || 0);
  return formatCell(c.kind, v);
}

/** Horizontal bars (top 12) or a line over time, drawn as plain SVG and HTML. */
export function ReportChartView({ chart, columns, rows }: { chart: ReportChart; columns: ReportColumn[]; rows: ReportRow[] }) {
  const x = columns.find((c) => c.key === chart.x);
  const ys = chart.y.map((k) => columns.find((c) => c.key === k)).filter((c): c is ReportColumn => !!c);
  if (!x || !ys.length || rows.length < 2) return null;
  const legend = (
    <div className="flex flex-wrap gap-4 text-caption text-fg-muted">
      {ys.map((y, i) => (
        <span key={y.key} className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-xs" style={{ background: SERIES[i] }} aria-hidden />
          {y.label}
        </span>
      ))}
    </div>
  );
  if (chart.type === 'line') {
    const W = 720;
    const H = 180;
    const max = Math.max(1, ...rows.flatMap((r) => ys.map((y) => Number(r[y.key]) || 0)));
    const step = rows.length > 1 ? W / (rows.length - 1) : W;
    const pts = (y: ReportColumn) => rows.map((r, i) => `${(i * step).toFixed(1)},${(H - ((Number(r[y.key]) || 0) / max) * (H - 10)).toFixed(1)}`).join(' ');
    return (
      <figure className="grid gap-2 rounded-md border border-border bg-surface p-4" data-testid="report-chart">
        {legend}
        <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" preserveAspectRatio="none" role="img" aria-label={`${ys.map((y) => y.label).join(' and ')} by ${x.label}`}>
          <line x1="0" y1={H - 0.5} x2={W} y2={H - 0.5} stroke="var(--color-border)" />
          {ys.map((y, i) => (
            <polyline key={y.key} points={pts(y)} fill="none" stroke={SERIES[i]} strokeWidth="2" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <div className="flex justify-between text-caption text-fg-muted">
          <span>{formatCell(x.kind, rows[0]![x.key])}</span>
          <span>Peak {short(ys[0]!, max)}</span>
          <span>{formatCell(x.kind, rows[rows.length - 1]![x.key])}</span>
        </div>
      </figure>
    );
  }
  const top = rows.slice(0, 12);
  const max = Math.max(1, ...top.flatMap((r) => ys.map((y) => Number(r[y.key]) || 0)));
  return (
    <figure className="grid gap-3 rounded-md border border-border bg-surface p-4" data-testid="report-chart">
      {legend}
      <ul className="grid gap-2">
        {top.map((r, i) => (
          <li key={i} className="grid grid-cols-[minmax(6rem,12rem)_1fr] items-center gap-3 text-ui">
            <span className="truncate text-fg" title={String(r[x.key] ?? '')}>{formatCell(x.kind, r[x.key])}</span>
            <span className="grid gap-1">
              {ys.map((y, k) => {
                const v = Number(r[y.key]) || 0;
                return (
                  <span key={y.key} className="flex items-center gap-2">
                    <span className="h-2.5 rounded-xs" style={{ width: `${Math.max(0.5, (v / max) * 100)}%`, background: SERIES[k] }} aria-hidden />
                    <span className="tnum shrink-0 text-caption text-fg-muted">{short(y, v)}</span>
                  </span>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > 12 ? <figcaption className="text-caption text-fg-muted">Top 12 of {rows.length.toLocaleString('en-IN')} shown.</figcaption> : null}
    </figure>
  );
}
