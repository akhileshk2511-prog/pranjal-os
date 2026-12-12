// Calendar factory. CALENDAR_PROVIDER=google picks the Google adapter, which stays inert without LIVE_MODE + keys.
import { GoogleCalendar } from './google';
import { MockCalendar } from './mock';
import type { CalendarAdapter } from './types';

export type * from './types';
export { CalendarNotConfiguredError } from './types';
export { MockCalendar } from './mock';

let mock: MockCalendar | null = null;
let google: GoogleCalendar | null = null;

export function mockCalendar(): MockCalendar {
  return (mock ??= new MockCalendar());
}

/** The calendar to sync with right now: Google when configured and live, otherwise the mock. */
export function calendar(): CalendarAdapter {
  if (process.env.CALENDAR_PROVIDER === 'google') {
    google ??= new GoogleCalendar();
    if (google.live) return google;
  }
  return mockCalendar();
}
