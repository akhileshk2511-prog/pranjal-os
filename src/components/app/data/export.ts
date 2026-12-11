'use client';
import type { DataColumn } from './types';

function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}

/** Neutralise spreadsheet formula injection (=, +, -, @ at the start). */
function safe(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCsv<T>(rows: T[], columns: DataColumn<T>[]): string {
  const cols = columns.filter((c) => !c.noExport);
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [cols.map((c) => esc(c.header)).join(',')];
  for (const r of rows) lines.push(cols.map((c) => esc(safe(cellText(c.value(r))))).join(','));
  return lines.join('\n');
}

export function exportCsv<T>(rows: T[], columns: DataColumn<T>[], name: string) {
  download(new Blob(['﻿' + toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
}

export async function exportXlsx<T>(rows: T[], columns: DataColumn<T>[], name: string) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(name.slice(0, 31));
  const cols = columns.filter((c) => !c.noExport);
  ws.columns = cols.map((c) => ({ header: c.header, key: c.id, width: Math.max(12, c.header.length + 4) }));
  ws.getRow(1).font = { bold: true };
  for (const r of rows) {
    const rec: Record<string, unknown> = {};
    for (const c of cols) {
      const v = c.value(r);
      rec[c.id] = typeof v === 'string' ? safe(v) : (v ?? null);
    }
    ws.addRow(rec);
  }
  const buf = await wb.xlsx.writeBuffer();
  download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`);
}
