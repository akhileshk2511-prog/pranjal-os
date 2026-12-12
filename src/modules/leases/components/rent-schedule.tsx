'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatINR } from '@/lib/format';
import { recordRentPaid } from '../actions';
import type { ScheduleRow } from '../types';

const VARIANT = { upcoming: 'neutral', due: 'warning', paid: 'success', partial: 'warning', overdue: 'danger', waived: 'neutral' } as const;
const LABEL = { upcoming: 'Upcoming', due: 'Due today', paid: 'Paid', partial: 'Part paid', overdue: 'Overdue', waived: 'Waived' } as const;

export function RentSchedule({ rows, canEdit }: { rows: ScheduleRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!rows.length) return <p className="text-ui text-fg-muted">No rent schedule yet.</p>;
  const pay = (r: ScheduleRow) =>
    start(async () => {
      const res = await recordRentPaid({ scheduleId: r.id, amountPaise: r.amountPaise - r.paidPaise });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`Rent for ${formatDate(r.periodStart)} marked received`);
        router.refresh();
      }
    });
  return (
    <div className="max-h-96 overflow-y-auto rounded-sm border border-border">
      <table className="w-full text-ui" data-testid="rent-schedule">
        <thead className="sticky top-0 bg-neutral-50 text-left text-ui-sm text-fg-muted dark:bg-surface-raised">
          <tr>
            <th className="px-3 py-1.5 font-medium">Period</th>
            <th className="px-3 py-1.5 font-medium">Due</th>
            <th className="px-3 py-1.5 text-right font-medium">Rent</th>
            <th className="px-3 py-1.5 font-medium">Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-border">
              <td className="tnum px-3 py-1.5">{formatDate(r.periodStart)} to {formatDate(r.periodEnd)}</td>
              <td className="tnum px-3 py-1.5">{formatDate(r.dueDate)}</td>
              <td className="tnum px-3 py-1.5 text-right">{formatINR(r.amountPaise)}</td>
              <td className="px-3 py-1.5"><Badge variant={VARIANT[r.status]}>{LABEL[r.status]}</Badge></td>
              <td className="px-3 py-1.5 text-right">
                {canEdit && r.status !== 'paid' && r.status !== 'waived' && r.status !== 'upcoming' && (
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => pay(r)}>Mark received</Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
