// Calendar sync contract. One event per visit on the agent's calendar; the visit code is the idempotency key.
export interface CalendarEvent {
  /** Stable external key: the visit id. Adapters map it to their own event id. */
  key: string;
  agentUserId: string;
  agentEmail: string | null;
  title: string;
  description: string;
  location: string | null;
  start: Date;
  end: Date;
  status: 'confirmed' | 'cancelled';
}

export interface CalendarAdapter {
  readonly key: 'mock' | 'google';
  /** True only when real credentials are configured and LIVE_MODE=true. */
  readonly live: boolean;
  upsert(event: CalendarEvent): Promise<{ externalId: string }>;
  remove(key: string): Promise<void>;
}

export class CalendarNotConfiguredError extends Error {
  constructor(msg = 'Google Calendar is not configured. Set GOOGLE_CALENDAR_CLIENT_ID, GOOGLE_CALENDAR_CLIENT_SECRET and LIVE_MODE=true.') {
    super(msg);
    this.name = 'CalendarNotConfiguredError';
  }
}
