// In-memory calendar. Development and tests: nothing leaves the machine.
import type { CalendarAdapter, CalendarEvent } from './types';

export class MockCalendar implements CalendarAdapter {
  readonly key = 'mock' as const;
  readonly live = false;
  readonly events = new Map<string, CalendarEvent & { externalId: string }>();

  async upsert(event: CalendarEvent): Promise<{ externalId: string }> {
    const externalId = this.events.get(event.key)?.externalId ?? `mock-cal-${event.key.slice(0, 8)}`;
    this.events.set(event.key, { ...event, externalId });
    if (process.env.NODE_ENV === 'development') console.log(`[calendar:mock] ${event.status} "${event.title}" ${event.start.toISOString()}`);
    return { externalId };
  }

  async remove(key: string): Promise<void> {
    this.events.delete(key);
  }
}
