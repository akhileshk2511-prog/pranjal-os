'use client';
// Scheduled reports: pause, resume, send now, delete.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatTime } from '@/lib/format';
import { deleteReportSchedule, sendScheduleNow, setReportScheduleActive } from '../actions';
import type { ScheduleRow } from '../queries';

const when = (iso: string | null) => (iso ? `${formatDate(iso)}, ${formatTime(iso)}` : 'Not yet');

export function SchedulesList({ rows }: { rows: ScheduleRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error ?? 'Something went wrong');
      else toast.success(done);
      router.refresh();
    });
  if (!rows.length) return <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted">No scheduled reports yet. Open any report and press Schedule.</p>;
  return (
    <ul className="grid gap-2" data-testid="schedule-list">
      {rows.map((r) => (
        <li key={r.id} className="grid gap-2 rounded-md border border-border bg-surface p-3 md:grid-cols-[1fr_auto]" data-testid="schedule-row">
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={r.href} className="font-medium text-fg hover:underline">{r.reportName}</Link>
              <Badge variant={r.isActive ? 'success' : 'neutral'}>{r.isActive ? 'On' : 'Paused'}</Badge>
            </div>
            <p className="text-caption text-fg-muted">
              {r.cadence} by {r.channels.map((c) => (c === 'whatsapp' ? 'WhatsApp' : 'email')).join(' and ')} to {r.recipients.join(', ') || 'nobody'}
            </p>
            <p className="text-caption text-fg-muted">Last sent: {when(r.lastRunAt)}{r.nextRunAt ? `. Next: ${when(r.nextRunAt)}` : ''}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" disabled={pending} data-testid="send-now" onClick={() => run(async () => {
              const res = await sendScheduleNow(r.id);
              return res.ok ? { ok: true } : res;
            }, 'Sent')}>Send now</Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setReportScheduleActive({ id: r.id, active: !r.isActive }), r.isActive ? 'Paused' : 'Resumed')}>{r.isActive ? 'Pause' : 'Resume'}</Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => deleteReportSchedule({ id: r.id }), 'Deleted')}>Delete</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
