// Visible date range per calendar view. Shared by the server page and the client calendar.
import { addDays, endOfMonth, endOfWeek, startOfDay, startOfMonth, startOfWeek } from 'date-fns';

export type CalendarViewMode = 'month' | 'week' | 'day';
export const WEEK_OPTS = { weekStartsOn: 1 as const };

export function rangeFor(view: CalendarViewMode, anchor: Date): { from: Date; to: Date } {
  if (view === 'month') return { from: startOfWeek(startOfMonth(anchor), WEEK_OPTS), to: addDays(startOfDay(endOfWeek(endOfMonth(anchor), WEEK_OPTS)), 1) };
  if (view === 'week') return { from: startOfWeek(anchor, WEEK_OPTS), to: addDays(startOfWeek(anchor, WEEK_OPTS), 7) };
  return { from: startOfDay(anchor), to: addDays(startOfDay(anchor), 1) };
}

