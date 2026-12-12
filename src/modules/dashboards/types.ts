// Dashboard framework contract. Tiles are registered once (registry.ts) and reused by role dashboards here and by
// reports, the custom builder and scheduled reports (M14 lane D).
import type { AppModule, RoleKey } from '@/lib/auth/types';
import type { PeriodRange } from './period';

export type TileFormat = 'count' | 'inr' | 'percent' | 'duration';
export type TileKind = 'kpi' | 'bars' | 'funnel' | 'list';

export interface KpiValue {
  kind: 'kpi';
  value: number | null;
  /** Same figure for the previous period; undefined for "right now" snapshot tiles. */
  previous?: number | null;
  /** Daily (or bucketed) series for the sparkline. */
  spark?: (number | null)[];
  hint?: string;
}

export interface BarItem {
  key: string;
  label: string;
  value: number;
  href?: string;
}

export interface BarsValue {
  kind: 'bars';
  items: BarItem[];
  hint?: string;
}

export interface FunnelValue {
  kind: 'funnel';
  steps: BarItem[];
  hint?: string;
}

export interface ListRow {
  id: string;
  title: string;
  sub?: string;
  meta?: string;
  href?: string;
}

export interface ListValue {
  kind: 'list';
  rows: ListRow[];
  empty: string;
}

export type TileValue = KpiValue | BarsValue | FunnelValue | ListValue;

/** A row of a drill-down table (the "table view" behind a tile). */
export interface DrillRow {
  id: string;
  cells: string[];
  href?: string;
}

export interface DrillTable {
  columns: string[];
  rows: DrillRow[];
  /** True when the list was cut at the row limit. */
  truncated: boolean;
}

export interface TileDef {
  key: string;
  label: string;
  /** One line on what the number means, shown on hover and in the report catalogue. */
  description: string;
  kind: TileKind;
  format: TileFormat;
  /** The viewer needs view permission on this module to see the tile. */
  module: AppModule;
  /** Higher is better (up), lower is better (down), or neither. Colours the change figure. */
  better?: 'up' | 'down';
  /** Rollup metrics the tile reads, so a dashboard fetches all of them in one query. */
  metrics?: string[];
  /** "period" tiles follow the period switch; "now" tiles show the current state. */
  timing: 'period' | 'now';
  /** Wider tiles (charts, lists) take two columns on large screens. */
  wide?: boolean;
  hasDrill?: boolean;
}

export type DashboardKey = 'director' | 'manager' | 'agent' | 'caller' | 'marketing' | 'accounts';

export interface DashboardDef {
  key: DashboardKey;
  label: string;
  description: string;
  tiles: string[];
}

export interface TileData {
  def: TileDef;
  value: TileValue;
}

export interface DashboardData {
  dashboard: DashboardDef;
  period: PeriodRange;
  tiles: TileData[];
  refreshedAt: string | null;
  /** Server time spent building the dashboard, for the perf panel and tests. */
  ms: number;
}

export type RoleDefault = Partial<Record<RoleKey, DashboardKey>>;
