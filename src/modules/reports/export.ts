// CSV and XLSX files for report exports, built on the server so every export is permission checked and audited.
import { exportHeader, exportValue, type ReportResult } from './types';

/** Neutralise spreadsheet formula injection (=, +, -, @ at the start of text). */
const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const csvEsc = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

function table(res: ReportResult): (string | number | null)[][] {
  const out = res.rows.map((r) => res.columns.map((c) => {
    const v = exportValue(c.kind, r[c.key]);
    return typeof v === 'string' ? safe(v) : v;
  }));
  if (res.totals) out.push(res.columns.map((c, i) => (i === 0 && (c.kind === 'text' || c.kind === 'date') ? 'Total' : exportValue(c.kind, res.totals![c.key]))));
  return out;
}

export function reportCsv(res: ReportResult): string {
  const lines = [res.columns.map((c) => csvEsc(exportHeader(c))).join(',')];
  for (const row of table(res)) lines.push(row.map((v) => (v === null ? '' : csvEsc(String(v)))).join(','));
  return '﻿' + lines.join('\r\n');
}

export async function reportXlsx(res: ReportResult): Promise<Buffer> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(res.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Report');
  ws.columns = res.columns.map((c) => ({ header: exportHeader(c), key: c.key, width: Math.max(12, exportHeader(c).length + 4) }));
  ws.getRow(1).font = { bold: true };
  res.columns.forEach((c, i) => {
    if (c.kind === 'money') ws.getColumn(i + 1).numFmt = '[$₹-4009]#,##,##0';
  });
  const rows = table(res);
  rows.forEach((r) => ws.addRow(r));
  if (res.totals) ws.getRow(rows.length + 1).font = { bold: true };
  ws.addRow([]);
  ws.addRow([`Period: ${res.from} to ${res.to}`]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function exportFilename(res: ReportResult, ext: 'csv' | 'xlsx'): string {
  const slug = res.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
  return `${slug}-${res.from}-to-${res.to}.${ext}`;
}
