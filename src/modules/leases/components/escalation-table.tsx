import { formatINR } from '@/lib/format';
import { escalationTable, totalRent } from '../service';

/** Rent bands across a term, with the total. Pure render, used by the form preview and the calculator. */
export function EscalationTable({ rentPaise, pct, every, months }: { rentPaise: number; pct: number | null; every: number | null; months: number }) {
  if (!rentPaise || months <= 0) return null;
  const rows = escalationTable(rentPaise, pct, every, months);
  return (
    <div className="rounded-sm border border-border" data-testid="escalation-table">
      <table className="w-full text-ui">
        <thead className="bg-neutral-50 text-left text-ui-sm text-fg-muted dark:bg-surface-raised">
          <tr>
            <th className="px-3 py-1.5 font-medium">Months</th>
            <th className="px-3 py-1.5 text-right font-medium">Rent a month</th>
            <th className="px-3 py-1.5 text-right font-medium">Increase</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.fromMonth} className="border-t border-border">
              <td className="tnum px-3 py-1.5">{r.fromMonth === r.toMonth ? r.fromMonth : `${r.fromMonth} to ${r.toMonth}`}</td>
              <td className="tnum px-3 py-1.5 text-right">{formatINR(r.rentPaise)}</td>
              <td className="tnum px-3 py-1.5 text-right text-fg-muted">{r.increasePaise ? `+${formatINR(r.increasePaise)}` : ''}</td>
            </tr>
          ))}
          <tr className="border-t border-border font-medium">
            <td className="px-3 py-1.5">Total over {months} months</td>
            <td className="tnum px-3 py-1.5 text-right" data-testid="escalation-total">{formatINR(totalRent(rentPaise, pct, every, months))}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
