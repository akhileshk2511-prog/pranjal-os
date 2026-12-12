// ROI table (server component): attributed leads, visits and closures against spend.
import { formatINR, formatINRCompact } from '@/lib/format';
import type { RoiRow } from '../models';

const th = 'py-2 pr-3 text-left font-medium text-fg-muted whitespace-nowrap';
const num = 'py-2 pr-3 text-right tabular-nums whitespace-nowrap';
const n1 = (v: number) => (Number.isInteger(v) ? v.toLocaleString('en-IN') : v.toLocaleString('en-IN', { maximumFractionDigits: 1 }));
const money = (v: number | null) => (v == null ? <span className="text-fg-muted">None</span> : formatINR(v));

export function roiLabel(roi: number | null): string {
  if (roi == null) return 'No spend';
  return `${roi >= 0 ? '+' : ''}${Math.round(roi * 100).toLocaleString('en-IN')}%`;
}

export function RoiTable({ rows, keyLabel, testId }: { rows: (RoiRow & { label: string })[]; keyLabel: string; testId: string }) {
  if (!rows.length) return <p className="rounded-lg border border-dashed border-border p-6 text-center text-fg-muted">No leads or spend in this period.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-ui" data-testid={testId}>
        <thead>
          <tr className="border-b border-border">
            <th className={th}>{keyLabel}</th>
            <th className={`${th} text-right`}>Spend</th>
            <th className={`${th} text-right`}>Leads</th>
            <th className={`${th} text-right`}>Cost per lead</th>
            <th className={`${th} text-right`}>Visits</th>
            <th className={`${th} text-right`}>Cost per visit</th>
            <th className={`${th} text-right`}>Closures</th>
            <th className={`${th} text-right`}>Cost per closure</th>
            <th className={`${th} text-right`}>Brokerage</th>
            <th className={`${th} text-right`}>ROI</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-border/60" data-row={r.key}>
              <td className="py-2 pr-3 font-medium">{r.label}</td>
              <td className={num}>{r.spendPaise ? formatINRCompact(r.spendPaise) : <span className="text-fg-muted">None</span>}</td>
              <td className={num}>{n1(r.leads)}</td>
              <td className={num}>{money(r.costPerLeadPaise)}</td>
              <td className={num}>{n1(r.visits)}</td>
              <td className={num}>{money(r.costPerVisitPaise)}</td>
              <td className={num}>{n1(r.bookings)}</td>
              <td className={num}>{money(r.costPerBookingPaise)}</td>
              <td className={num}>{r.revenuePaise ? formatINRCompact(r.revenuePaise) : <span className="text-fg-muted">None</span>}</td>
              <td className={`${num} ${r.roi == null ? 'text-fg-muted' : r.roi >= 0 ? 'text-success-text' : 'text-danger-text'}`}>{roiLabel(r.roi)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
