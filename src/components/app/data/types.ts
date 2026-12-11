// Shared list primitives (DataTable, DetailPanel). Used by listings, buildings, owners, leads ...
import type * as React from 'react';

export interface DataColumn<T> {
  id: string;
  header: string;
  /** Plain value used for sorting, CSV/XLSX export and default rendering. */
  value: (row: T) => string | number | boolean | Date | null | undefined;
  /** Custom cell. Defaults to String(value). */
  cell?: (row: T) => React.ReactNode;
  /** CSS grid track, e.g. 'minmax(220px,2fr)' or '120px'. Default 'minmax(120px,1fr)'. */
  width?: string;
  align?: 'left' | 'right';
  sortable?: boolean; // default true
  /** Hide below this breakpoint to keep mobile tables readable. */
  hideBelow?: 'sm' | 'md' | 'lg';
  /** Exclude from export (e.g. action columns). */
  noExport?: boolean;
}

export type FilterValue = string | string[] | boolean | [number | null, number | null];

export interface FilterDef<T> {
  id: string;
  label: string;
  kind: 'select' | 'multi' | 'boolean' | 'range';
  options?: { value: string; label: string }[];
  /** For range filters: formats chip text, e.g. ₹ or sq ft. */
  formatRange?: (v: [number | null, number | null]) => string;
  test: (row: T, value: FilterValue) => boolean;
}

export interface ViewDefinition {
  filters: Record<string, FilterValue>;
  sort?: { field: string; dir: 'asc' | 'desc' }[];
  columns?: string[];
  q?: string;
}

export interface SavedViewRow {
  id: string;
  name: string;
  isShared: boolean;
  isTeamDefault: boolean;
  mine: boolean;
  definition: ViewDefinition;
}

export interface BulkAction<T> {
  id: string;
  label: string;
  icon?: React.ReactNode;
  variant?: 'secondary' | 'danger';
  run: (rows: T[]) => void | Promise<void>;
}
