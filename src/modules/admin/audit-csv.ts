// CSV formatting for audit exports. Pure; unit tested.
import type { AuditRow } from './audit';

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(rows: AuditRow[]): string {
  const head = ['Time (IST)', 'User', 'Actor type', 'Action', 'Entity type', 'Entity id', 'Summary', 'Changes', 'IP'];
  const fmt = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata' });
  const lines = rows.map((r) =>
    [fmt.format(new Date(r.createdAt)), r.actorName ?? r.actorId, r.actorType, r.action, r.entityType, r.entityId, r.summary, r.changes, r.ip]
      .map(csvCell)
      .join(','),
  );
  return [head.map(csvCell).join(','), ...lines].join('\r\n');
}

