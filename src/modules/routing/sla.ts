// First-contact SLA: status for badges, and the escalation schedule. Pure, clock passed in.
import { addWorkingMinutes, type Calendar } from './time';
import type { EscalationStep } from './types';

export type SlaState = 'none' | 'met' | 'on_track' | 'due_soon' | 'breached';

export interface SlaLeadFields {
  slaDueAt: Date | string | null;
  firstContactedAt: Date | string | null;
  slaBreached?: boolean | null;
  status?: string | null;
}

export interface SlaStatus {
  state: SlaState;
  /** Minutes until due (negative when overdue); null when there is no running clock. */
  minutesLeft: number | null;
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
}

const toDate = (v: Date | string | null | undefined): Date | null => (v == null ? null : v instanceof Date ? v : new Date(v));

/** Badge state for lists and the lead record. "Due soon" is the last 2 minutes or 20% of the window, whichever is larger. */
export function slaStatus(lead: SlaLeadFields, now: Date = new Date()): SlaStatus {
  const due = toDate(lead.slaDueAt);
  const contacted = toDate(lead.firstContactedAt);
  if (contacted) {
    const late = due ? contacted.getTime() > due.getTime() : false;
    return late
      ? { state: 'met', minutesLeft: null, label: 'Contacted late', tone: 'warning' }
      : { state: 'met', minutesLeft: null, label: 'Contacted in time', tone: 'success' };
  }
  if (lead.status && !['new', 'open'].includes(lead.status)) return { state: 'none', minutesLeft: null, label: '', tone: 'neutral' };
  if (!due) return { state: 'none', minutesLeft: null, label: '', tone: 'neutral' };
  const mins = Math.round((due.getTime() - now.getTime()) / 60_000);
  if (lead.slaBreached || mins < 0) {
    const over = Math.abs(mins);
    return { state: 'breached', minutesLeft: mins, label: over >= 60 ? `SLA breached ${Math.round(over / 60)} h ago` : `SLA breached ${over} min ago`, tone: 'danger' };
  }
  if (mins <= 2) return { state: 'due_soon', minutesLeft: mins, label: mins <= 0 ? 'Call now' : `Call within ${mins} min`, tone: 'warning' };
  return {
    state: 'on_track',
    minutesLeft: mins,
    label: mins >= 60 ? `First call due in ${Math.round(mins / 60)} h` : `First call due in ${mins} min`,
    tone: 'neutral',
  };
}

/** Due time for a new lead: the clock runs only in working hours (a 9 PM lead is due shortly after opening). */
export function slaDueAt(cal: Calendar, from: Date, minutes: number): Date {
  return addWorkingMinutes(cal, from, minutes);
}

export interface PlannedStep extends EscalationStep {
  at: Date;
}

/** When each ladder step fires, counting working minutes after the due time. */
export function ladder(cal: Calendar, due: Date, steps: EscalationStep[]): PlannedStep[] {
  return [...steps]
    .sort((a, b) => a.step - b.step)
    .map((s) => ({ ...s, at: s.afterMinutes > 0 ? addWorkingMinutes(cal, due, s.afterMinutes) : due }));
}

/** Steps due to run at `now` that have not run yet (level is the highest step already done). */
export function dueSteps(plan: PlannedStep[], doneLevel: number, now: Date): PlannedStep[] {
  return plan.filter((s) => s.step > doneLevel && s.at.getTime() <= now.getTime());
}
