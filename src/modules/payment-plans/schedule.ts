// Payment plan schedule (F10.5). Pure: splits the agreement value across plan stages and works out due dates.
// Construction-linked stages fall due DEMAND_DUE_DAYS after the milestone is achieved; until then they show the
// planned date as a forecast. The last stage absorbs rounding so the schedule adds up to the agreement value.
import { roundRupee } from '@/modules/pricing/engine';

export const DEMAND_DUE_DAYS = 15;

export type PlanTrigger = 'on_booking' | 'on_agreement' | 'days_after_booking' | 'construction_milestone' | 'on_possession';

export interface PlanStage {
  id: string;
  sequence: number;
  name: string;
  percent: number;
  trigger: PlanTrigger;
  daysOffset: number | null;
  milestoneId: string | null;
}

export interface ScheduleContext {
  bookingDate: string; // yyyy-mm-dd (IST)
  agreementDate?: string | null;
  possessionDate?: string | null;
  milestones?: Record<string, { plannedDate: string | null; achievedOn: string | null }>;
}

export interface ScheduleRow {
  stageId: string;
  sequence: number;
  name: string;
  percent: number;
  amountPaise: number;
  gstPaise: number;
  /** Date the demand falls due, when it can be raised now. */
  dueDate: string | null;
  /** Forecast date when not yet triggered. */
  forecastDate: string | null;
  triggered: boolean;
}

export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function validatePlan(stages: Pick<PlanStage, 'percent'>[]): string | null {
  const sum = Math.round(stages.reduce((s, x) => s + x.percent, 0) * 1000) / 1000;
  if (stages.length === 0) return 'Add at least one stage';
  if (sum !== 100) return `Stages add up to ${sum}%, they must add up to 100%`;
  if (stages.some((s) => s.percent <= 0)) return 'Every stage needs a percentage above zero';
  return null;
}

export function buildSchedule(stages: PlanStage[], agreementValuePaise: number, gstPercent: number, ctx: ScheduleContext): ScheduleRow[] {
  const sorted = [...stages].sort((a, b) => a.sequence - b.sequence);
  let allocated = 0;
  const totalGst = roundRupee((agreementValuePaise * gstPercent) / 100);
  let gstAllocated = 0;
  return sorted.map((s, idx) => {
    const last = idx === sorted.length - 1;
    const amountPaise = last ? agreementValuePaise - allocated : roundRupee((agreementValuePaise * s.percent) / 100);
    const gstPaise = last ? totalGst - gstAllocated : roundRupee((amountPaise * gstPercent) / 100);
    allocated += amountPaise;
    gstAllocated += gstPaise;
    let dueDate: string | null = null;
    let forecastDate: string | null = null;
    switch (s.trigger) {
      case 'on_booking':
        dueDate = ctx.bookingDate;
        break;
      case 'days_after_booking':
        dueDate = addDays(ctx.bookingDate, s.daysOffset ?? 0);
        break;
      case 'on_agreement':
        if (ctx.agreementDate) dueDate = addDays(ctx.agreementDate, 0);
        else forecastDate = addDays(ctx.bookingDate, 30);
        break;
      case 'construction_milestone': {
        const m = s.milestoneId ? ctx.milestones?.[s.milestoneId] : undefined;
        if (m?.achievedOn) dueDate = addDays(m.achievedOn, DEMAND_DUE_DAYS);
        else forecastDate = m?.plannedDate ?? null;
        break;
      }
      case 'on_possession':
        forecastDate = ctx.possessionDate ?? null;
        break;
    }
    return { stageId: s.id, sequence: s.sequence, name: s.name, percent: s.percent, amountPaise, gstPaise, dueDate, forecastDate, triggered: dueDate !== null };
  });
}
