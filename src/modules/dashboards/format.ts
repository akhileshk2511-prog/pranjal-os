// Tile value formatting (Indian formats). Pure.
import { formatCount, formatINRCompact, formatPercent } from '@/lib/format';
import type { TileFormat } from './types';

/** 45 s, 12 min, 1 hr 5 min, 2 d 3 hr. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} hr ${m % 60} min` : `${h} hr`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} hr` : `${d} d`;
}

export function formatTileValue(format: TileFormat, v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'No data';
  switch (format) {
    case 'count':
      return formatCount(Math.round(v));
    case 'inr':
      return formatINRCompact(v);
    case 'percent':
      return formatPercent(v);
    case 'duration':
      return formatDuration(v);
  }
}

/** "+12%", "-3%", "No change". */
export function formatChange(pct: number | null): string {
  if (pct === null) return 'New';
  if (Math.abs(pct) < 0.5) return 'No change';
  const r = Math.abs(pct) >= 10 ? Math.round(pct) : Number(pct.toFixed(1));
  return `${r > 0 ? '+' : ''}${r}%`;
}

/** good, bad or neutral, given which direction is better. */
export function changeTone(pct: number | null, better?: 'up' | 'down'): 'good' | 'bad' | 'neutral' {
  if (pct === null || !better || Math.abs(pct) < 0.5) return 'neutral';
  return (pct > 0) === (better === 'up') ? 'good' : 'bad';
}
