// Dashboard tiles. Server components only: plain HTML and inline SVG, no client JavaScript.
// Single-series marks use one hue (chart-1); text stays in text tokens; every mark has a native hover title,
// and the drill-down page is the table view behind a tile.
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { changeTone, formatChange, formatTileValue } from '../format';
import { change } from '../metrics';
import type { BarItem, KpiValue, ListValue, TileData, TileFormat } from '../types';

function Sparkline({ values, label }: { values: (number | null)[]; label: string }) {
  const nums = values.filter((v): v is number => v !== null);
  if (nums.length < 2) return null;
  const max = Math.max(...nums);
  const min = Math.min(0, ...nums);
  const span = max - min || 1;
  const W = 240;
  const H = 32;
  const step = W / (values.length - 1);
  // Gaps (null) break the line instead of drawing a false zero.
  const segments: string[] = [];
  let cur: string[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (cur.length) segments.push(cur.join(' '));
      cur = [];
      return;
    }
    cur.push(`${(i * step).toFixed(1)},${(H - 3 - ((v - min) / span) * (H - 6)).toFixed(1)}`);
  });
  if (cur.length) segments.push(cur.join(' '));
  const lastIdx = values.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).pop() ?? 0;
  const last = values[lastIdx] as number;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-8 w-full overflow-visible" role="img" aria-label={label}>
      <title>{label}</title>
      {segments.map((pts, i) => (
        <polyline key={i} points={pts} fill="none" stroke="var(--color-chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      ))}
      <circle cx={lastIdx * step} cy={H - 3 - ((last - min) / span) * (H - 6)} r={3} fill="var(--color-chart-1)" stroke="var(--color-surface)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Change({ value, previous, better, previousLabel }: { value: number | null; previous: number | null | undefined; better?: 'up' | 'down'; previousLabel: string }) {
  if (previous === undefined) return null;
  const pct = change(value, previous);
  const tone = changeTone(pct, better);
  const Icon = pct === null || Math.abs(pct) < 0.5 ? Minus : pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="mt-1 flex items-center gap-1 text-caption" data-testid="tile-change">
      <span
        className={cn(
          'inline-flex items-center gap-0.5 font-medium',
          tone === 'good' && 'text-success-text',
          tone === 'bad' && 'text-danger-text',
          tone === 'neutral' && 'text-fg-muted',
        )}
      >
        <Icon className="size-3.5" aria-hidden />
        {formatChange(pct)}
      </span>
      <span className="text-fg-muted">{previousLabel}</span>
    </div>
  );
}

function Kpi({ v, format, better, label, previousLabel }: { v: KpiValue; format: TileFormat; better?: 'up' | 'down'; label: string; previousLabel: string }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="tnum font-display text-h2 font-bold whitespace-nowrap text-fg" data-testid="tile-value">{formatTileValue(format, v.value)}</div>
      <Change value={v.value} previous={v.previous} better={better} previousLabel={previousLabel} />
      {v.hint ? <div className="mt-1 text-caption text-fg-muted">{v.hint}</div> : null}
      {v.spark ? <div className="mt-auto pt-3"><Sparkline values={v.spark} label={`${label}, day by day`} /></div> : null}
    </div>
  );
}

function Bars({ items, format, empty }: { items: BarItem[]; format: TileFormat; empty: string }) {
  if (!items.length || items.every((i) => i.value === 0)) return <p className="py-6 text-center text-ui text-fg-muted">{empty}</p>;
  const max = Math.max(...items.map((i) => i.value)) || 1;
  return (
    <ul className="grid gap-2" data-testid="tile-bars">
      {items.map((i) => {
        const text = formatTileValue(format, i.value);
        return (
          <li key={i.key} className="grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-3 text-ui" title={`${i.label}: ${text}`}>
            <span className="truncate text-fg">{i.label}</span>
            <span className="h-3 rounded-r-xs bg-canvas-alt" aria-hidden>
              <span className="block h-3 rounded-r-xs bg-chart-1" style={{ width: `${Math.max(2, (i.value / max) * 100)}%` }} />
            </span>
            <span className="tnum text-right text-fg-muted">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

function List({ v }: { v: ListValue }) {
  if (!v.rows.length) return <p className="py-6 text-center text-ui text-fg-muted">{v.empty}</p>;
  return (
    <ul className="divide-y divide-border" data-testid="tile-list">
      {v.rows.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-ui">
          <div className="min-w-0">
            {r.href ? <Link href={r.href} className="font-medium text-fg hover:underline">{r.title}</Link> : <span className="font-medium text-fg">{r.title}</span>}
            {r.sub ? <div className="truncate text-caption text-fg-muted">{r.sub}</div> : null}
          </div>
          {r.meta ? <span className="shrink-0 text-caption text-fg-muted capitalize">{r.meta}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function DashboardTile({ tile, period, previousLabel }: { tile: TileData; period: string; previousLabel: string }) {
  const { def, value } = tile;
  return (
    <section
      className={cn('flex flex-col rounded-md border border-border bg-surface p-4 shadow-xs', def.wide && 'sm:col-span-2')}
      data-testid="dash-tile"
      data-tile={def.key}
      aria-label={def.label}
    >
      <header className="mb-2 flex items-start justify-between gap-2">
        <h2 className="text-ui-sm font-medium text-fg-muted" title={def.description}>
          {def.label}
          {def.timing === 'now' ? <span className="ml-1.5 rounded-xs bg-canvas-alt px-1 py-px text-caption">Now</span> : null}
        </h2>
        {def.hasDrill ? (
          <Link href={`/app/dashboard/drill/${def.key}?period=${period}`} className="shrink-0 text-caption text-primary hover:underline" data-testid="tile-drill">
            See list
          </Link>
        ) : null}
      </header>
      {value.kind === 'kpi' ? <Kpi v={value} format={def.format} better={def.better} label={def.label} previousLabel={previousLabel} /> : null}
      {value.kind === 'bars' ? <Bars items={value.items} format={def.format} empty="Nothing in this period." /> : null}
      {value.kind === 'funnel' ? <Bars items={value.steps} format={def.format} empty="Nothing open right now." /> : null}
      {value.kind === 'list' ? <List v={value} /> : null}
      {(value.kind === 'bars' || value.kind === 'funnel') && value.hint ? <p className="mt-2 text-caption text-fg-muted">{value.hint}</p> : null}
    </section>
  );
}
