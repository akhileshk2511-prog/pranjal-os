// File parsing, header detection, mapping suggestions and row validation. Pure and shared by browser and worker.
import Papa from 'papaparse';
import type { ImportField, ImportSpec, Mapping, RowError } from './types';

export const MAX_ROWS = 20_000;
export const MAX_BYTES = 10 * 1024 * 1024;

export interface ParsedSheet {
  headers: string[];
  rows: string[][];
  /** 1-based line number in the source file of each data row (for error reports). */
  lineNumbers: number[];
}

export class ImportFileError extends Error {}

function cellText(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[]; hyperlink?: string };
    if (o.richText) return o.richText.map((r) => r.text).join('');
    if (o.result !== undefined) return cellText(o.result);
    if (o.text !== undefined) return cellText(o.text);
    if (o.hyperlink) return String(o.hyperlink);
    return '';
  }
  return String(v).trim();
}

/** Picks the header row: the first of the first 10 rows with at least 2 non-empty cells. */
export function detectHeader(grid: string[][]): number {
  for (let i = 0; i < Math.min(10, grid.length); i++) {
    if ((grid[i] ?? []).filter((c) => c.trim() !== '').length >= 2) return i;
  }
  return 0;
}

export function sheetFromGrid(grid: string[][]): ParsedSheet {
  const h = detectHeader(grid);
  const headerRow = grid[h] ?? [];
  const width = headerRow.length;
  const seen = new Map<string, number>();
  const headers = headerRow.map((raw, i) => {
    const base = raw.trim() || `Column ${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base} (${n})` : base;
  });
  const rows: string[][] = [];
  const lineNumbers: number[] = [];
  for (let i = h + 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    if (r.every((c) => c.trim() === '')) continue;
    rows.push(Array.from({ length: width }, (_, k) => (r[k] ?? '').trim()));
    lineNumbers.push(i + 1);
    if (rows.length > MAX_ROWS) throw new ImportFileError(`This file has more than ${MAX_ROWS.toLocaleString('en-IN')} rows. Split it and import in parts.`);
  }
  return { headers, rows, lineNumbers };
}

export function parseCsv(text: string): ParsedSheet {
  const res = Papa.parse<string[]>(text.replace(/^﻿/, ''), { skipEmptyLines: false });
  const grid = (res.data as unknown[][]).map((r) => r.map(cellText));
  return sheetFromGrid(grid);
}

/** .xlsx via exceljs (first visible sheet). Legacy .xls (Excel 97 to 2003) is refused with a clear message. */
export async function parseXlsx(buf: ArrayBuffer): Promise<ParsedSheet> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets.find((w) => w.state !== 'hidden') ?? wb.worksheets[0];
  if (!ws) throw new ImportFileError('This workbook has no sheets.');
  const grid: string[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    const vals = row.values as unknown[]; // 1-based
    grid[n - 1] = vals.slice(1).map(cellText);
  });
  for (let i = 0; i < grid.length; i++) grid[i] ??= [];
  return sheetFromGrid(grid);
}

export async function parseFile(name: string, buf: ArrayBuffer): Promise<ParsedSheet> {
  if (buf.byteLength > MAX_BYTES) throw new ImportFileError('Files up to 10 MB can be imported. Split larger files.');
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'csv' || ext === 'txt' || ext === 'tsv') return parseCsv(new TextDecoder('utf-8').decode(buf));
  if (ext === 'xlsx' || ext === 'xlsm') return parseXlsx(buf);
  if (ext === 'xls') {
    throw new ImportFileError('Old Excel files (.xls) are not supported yet. In Excel, use Save As and choose .xlsx or .csv, then upload again.');
  }
  throw new ImportFileError('Upload a .csv or .xlsx file.');
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Auto-suggests header for each field: exact alias, then alias contained in header. Each header used once. */
export function suggestMapping(headers: string[], fields: ImportField[]): Mapping {
  const out: Mapping = {};
  const used = new Set<string>();
  const nh = headers.map((h) => ({ h, n: norm(h) }));
  for (const pass of ['exact', 'contains'] as const) {
    for (const f of fields) {
      if (out[f.key]) continue;
      const keys = [f.key, f.label, ...f.aliases].map(norm).filter(Boolean);
      const hit = nh.find(
        ({ h, n }) => !used.has(h) && (pass === 'exact' ? keys.includes(n) : keys.some((k) => k.length >= 3 && (n.includes(k) || k.includes(n)) && n.length >= 2)),
      );
      if (hit) {
        out[f.key] = hit.h;
        used.add(hit.h);
      }
    }
  }
  return out;
}

export function mapRecord(headers: string[], row: string[], mapping: Mapping): Record<string, string | undefined> {
  const rec: Record<string, string | undefined> = {};
  for (const [field, header] of Object.entries(mapping)) {
    if (field.startsWith('__')) continue;
    const i = headers.indexOf(header);
    const v = i >= 0 ? row[i] : undefined;
    rec[field] = v === '' ? undefined : v;
  }
  return rec;
}

export function missingRequired<R>(spec: ImportSpec<R>, mapping: Mapping): string[] {
  return spec.fields.filter((f) => f.required && !mapping[f.key]).map((f) => f.label);
}

export type RowResult<R> = { ok: true; line: number; data: R } | { ok: false; line: number; error: string };

/** Validates mapped rows; errors name the field and the problem in plain words. */
export function validateRows<R>(spec: ImportSpec<R>, sheet: ParsedSheet, mapping: Mapping, limit?: number): RowResult<R>[] {
  const n = limit ? Math.min(limit, sheet.rows.length) : sheet.rows.length;
  const out: RowResult<R>[] = [];
  for (let i = 0; i < n; i++) {
    const line = sheet.lineNumbers[i] ?? i + 2;
    const res = spec.rowSchema.safeParse(mapRecord(sheet.headers, sheet.rows[i]!, mapping));
    if (res.success) out.push({ ok: true, line, data: res.data });
    else {
      const label = (k: PropertyKey | undefined) => spec.fields.find((f) => f.key === k)?.label ?? String(k ?? 'Row');
      out.push({ ok: false, line, error: res.error.issues.map((iss) => `${label(iss.path[0])}: ${iss.message}`).join('; ') });
    }
  }
  return out;
}

export function errorsToCsv(errors: RowError[]): string {
  const esc = (s: string) => {
    const t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // no formula injection in spreadsheets
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return ['Row,Problem', ...errors.map((e) => `${e.row},${esc(e.error)}`)].join('\n') + '\n';
}

export function templateCsv<R>(spec: ImportSpec<R>): string {
  const headers = spec.fields.map((f) => f.label);
  const lines = [headers.join(',')];
  for (const s of spec.sample) lines.push(spec.fields.map((f) => (s[f.key] ?? '').replace(/,/g, ' ')).join(','));
  return lines.join('\n') + '\n';
}
