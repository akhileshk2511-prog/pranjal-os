'use client';
// Schedule a report to arrive by email and WhatsApp on a daily, weekly or monthly timetable (IST).
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { createReportSchedule } from '../actions';
import { WEEKDAYS, type Frequency } from '../range';

const field = 'h-9 rounded-sm border border-border bg-surface px-2 text-ui max-md:h-11';

export function ScheduleDialog({ reportKey, reportId, reportName, people, meId }: { reportKey?: string; reportId?: string; reportName: string; people: { id: string; name: string; hasPhone: boolean }[]; meId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [frequency, setFrequency] = useState<Frequency>('weekly');
  const [time, setTime] = useState('09:00');
  const [weekday, setWeekday] = useState(1);
  const [monthDay, setMonthDay] = useState(1);
  const [email, setEmail] = useState(true);
  const [wa, setWa] = useState(false);
  const [who, setWho] = useState<string[]>([meId]);
  const [error, setError] = useState<string | null>(null);

  function submit() {
    const [h, m] = time.split(':').map(Number);
    const channels = [...(email ? ['email' as const] : []), ...(wa ? ['whatsapp' as const] : [])];
    setError(null);
    start(async () => {
      const r = await createReportSchedule({
        reportKey: reportKey ?? null, reportId: reportId ?? null, frequency, hour: h ?? 9, minute: m ?? 0,
        ...(frequency === 'weekly' ? { weekday } : {}), ...(frequency === 'monthly' ? { monthDay } : {}),
        channels, recipientUserIds: who,
      });
      if (!r.ok) {
        setError(Object.values(r.fieldErrors ?? {})[0]?.[0] ?? r.error);
        return;
      }
      toast.success(`${reportName} is scheduled`);
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" data-testid="open-schedule">Schedule</Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Schedule {reportName}</DialogTitle>
          <DialogDescription>Each person gets the report with only the data they can see. Times are India time.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="flex flex-wrap gap-2">
            <label className="grid gap-1 text-caption text-fg-muted">
              How often
              <select className={field} value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)} data-testid="schedule-frequency">
                <option value="daily">Every day (yesterday)</option>
                <option value="weekly">Every week (last 7 days)</option>
                <option value="monthly">Every month (last month)</option>
              </select>
            </label>
            {frequency === 'weekly' ? (
              <label className="grid gap-1 text-caption text-fg-muted">
                Day
                <select className={field} value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </label>
            ) : null}
            {frequency === 'monthly' ? (
              <label className="grid gap-1 text-caption text-fg-muted">
                Day of month
                <select className={field} value={monthDay} onChange={(e) => setMonthDay(Number(e.target.value))}>
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
            ) : null}
            <label className="grid gap-1 text-caption text-fg-muted">
              Time
              <input type="time" className={field} value={time} onChange={(e) => setTime(e.target.value)} step={900} />
            </label>
          </div>
          <fieldset className="grid gap-1">
            <legend className="text-caption text-fg-muted">Send by</legend>
            <div className="flex gap-4 text-ui">
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} data-testid="schedule-email" /> Email</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={wa} onChange={(e) => setWa(e.target.checked)} data-testid="schedule-whatsapp" /> WhatsApp</label>
            </div>
          </fieldset>
          <fieldset className="grid gap-1">
            <legend className="text-caption text-fg-muted">Send to</legend>
            <div className="grid max-h-44 gap-1 overflow-y-auto rounded-sm border border-border p-2 text-ui">
              {people.map((p) => (
                <label key={p.id} className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={who.includes(p.id)} onChange={(e) => setWho((w) => (e.target.checked ? [...w, p.id] : w.filter((x) => x !== p.id)))} />
                  {p.name}{p.id === meId ? ' (you)' : ''}{wa && !p.hasPhone ? <span className="text-caption text-fg-muted">, no WhatsApp number</span> : null}
                </label>
              ))}
            </div>
          </fieldset>
          {error ? <p className="text-ui text-danger-text" role="alert">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={pending} data-testid="save-schedule">{pending ? 'Saving' : 'Save schedule'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
