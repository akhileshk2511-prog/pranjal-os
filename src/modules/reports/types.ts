// Report contracts shared by the catalogue, the custom builder, the screens and the exports. Pure: safe on the client.
import { formatCount, formatDate, formatINR, formatPercent } from '@/lib/format';

export type ColumnKind = 'text' | 'count' | 'number' | 'money' | 'percent' | 'minutes' | 'days' | 'date';
/** How the totals row treats a column. Ratios are recomputed by the report, so they default to none. */
export type TotalKind = 'sum' | 'avg' | 'none';

export interface ReportColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  total?: TotalKind;
}

export interface ReportChart {
  type: 'bar' | 'line';
  /** Column used for labels. */
  x: string;
  /** Numeric columns drawn as series (first is primary). */
  y: string[];
}

export type ReportCategory = 'Leads' | 'Team' | 'Calls' | 'Visits' | 'Listings' | 'Projects' | 'Finance' | 'Rentals' | 'Marketing';
export const CATEGORIES: ReportCategory[] = ['Leads', 'Team', 'Calls', 'Visits', 'Listings', 'Projects', 'Finance', 'Rentals', 'Marketing'];

export type ReportRow = Record<string, string | number | null>;

export interface ReportResult {
  key: string;
  name: string;
  description: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  totals: ReportRow | null;
  chart: ReportChart | null;
  from: string;
  to: string;
  /** Server time spent on the query, for the perf budget. */
  ms: number;
  truncated: boolean;
}

export interface ReportSummary {
  key: string;
  name: string;
  description: string;
  category: ReportCategory;
  usesDates: boolean;
  filters: ReportFilterKey[];
}

export type ReportFilterKey = 'agent' | 'source' | 'project';

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Display text in Indian formats. */
export function formatCell(kind: ColumnKind, v: unknown): string {
  if (v === null || v === undefined || v === '') return kind === 'text' ? '' : '-';
  switch (kind) {
    case 'text':
      return String(v);
    case 'count':
      return formatCount(Math.round(num(v) ?? 0));
    case 'number': {
      const n = num(v) ?? 0;
      return Number.isInteger(n) ? formatCount(n) : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(n);
    }
    case 'money':
      return formatINR(num(v) ?? 0);
    case 'percent':
      return formatPercent(num(v) ?? 0);
    case 'minutes': {
      const m = num(v) ?? 0;
      if (m < 60) return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(m)} min`;
      const h = Math.floor(m / 60);
      return `${h} h ${Math.round(m - h * 60)} min`;
    }
    case 'days':
      return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(num(v) ?? 0)} days`;
    case 'date':
      return formatDate(String(v));
  }
}

/** Value written to CSV and XLSX: numbers stay numbers (money in rupees), text stays text. */
export function exportValue(kind: ColumnKind, v: unknown): string | number | null {
  if (v === null || v === undefined || v === '') return null;
  if (kind === 'text' || kind === 'date') return String(v);
  const n = num(v);
  if (n === null) return null;
  return kind === 'money' ? Math.round(n) / 100 : Math.round(n * 10) / 10;
}

export function exportHeader(c: ReportColumn): string {
  return c.kind === 'money' ? `${c.label} (₹)` : c.label;
}

const isNumericKind = (k: ColumnKind) => k !== 'text' && k !== 'date';

/** Totals row: sums by default for counts and money, averages where asked, blanks for ratios. */
export function computeTotals(columns: ReportColumn[], rows: ReportRow[]): ReportRow | null {
  if (rows.length < 2) return null;
  const out: ReportRow = {};
  let any = false;
  columns.forEach((c, i) => {
    const mode: TotalKind = c.total ?? (c.kind === 'count' || c.kind === 'money' ? 'sum' : 'none');
    if (i === 0 && !isNumericKind(c.kind)) {
      out[c.key] = 'Total';
      return;
    }
    if (mode === 'none' || !isNumericKind(c.kind)) {
      out[c.key] = null;
      return;
    }
    const vals = rows.map((r) => num(r[c.key])).filter((n): n is number => n !== null);
    if (!vals.length) {
      out[c.key] = null;
      return;
    }
    const sum = vals.reduce((a, b) => a + b, 0);
    out[c.key] = mode === 'sum' ? sum : sum / vals.length;
    any = true;
  });
  return any ? out : null;
}

/** Safe percentage. */
export const pct = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);
