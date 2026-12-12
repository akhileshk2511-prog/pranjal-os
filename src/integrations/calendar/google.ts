// Google Calendar adapter stub. Inert until LIVE_MODE=true and OAuth client keys are set; the OAuth consent flow
// and token storage per agent are part of the integrations milestone. Until then every call throws, and callers
// fall back to the mock.
import { CalendarNotConfiguredError, type CalendarAdapter } from './types';

export class GoogleCalendar implements CalendarAdapter {
  readonly key = 'google' as const;
  readonly live: boolean;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.live = env.LIVE_MODE === 'true' && !!env.GOOGLE_CALENDAR_CLIENT_ID && !!env.GOOGLE_CALENDAR_CLIENT_SECRET;
  }

  async upsert(): Promise<{ externalId: string }> {
    throw new CalendarNotConfiguredError(this.live ? 'Google Calendar OAuth per agent is not connected yet' : undefined);
  }

  async remove(): Promise<void> {
    throw new CalendarNotConfiguredError(this.live ? 'Google Calendar OAuth per agent is not connected yet' : undefined);
  }
}
