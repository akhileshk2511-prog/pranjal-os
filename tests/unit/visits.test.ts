// M8 visits (pure): slot finder in IST, reminder plan, check-in distance, day route, transitions, calendar mock.
import { describe, expect, it } from 'vitest';
import { clashes, findSlots, istInstant, istParts, slotLabel } from '@/modules/visits/slots';
import { canMove, clientCanChange, distanceM, orderRoute, reminderPlan, travelMinutes, visitCode } from '@/modules/visits/service';
import { bookVisitInput, feedbackInput } from '@/modules/visits/schema';
import { MockCalendar } from '@/integrations/calendar/mock';
import { GoogleCalendar } from '@/integrations/calendar/google';

// Monday 14 Dec 2026, 09:00 IST
const MON_9 = istInstant(2026, 11, 14, 9);

describe('slot finder', () => {
  it('starts after the minimum notice inside working hours, IST', () => {
    const s = findSlots({ now: MON_9, busy: [] });
    expect(s.length).toBe(6);
    const first = new Date(s[0]!.start);
    expect(istParts(first)).toMatchObject({ day: 14, h: 11, min: 0 }); // 2 h notice from 9:00
    expect(s[0]!.label).toBe('Today, 11:00 am');
    for (const x of s) {
      const p = istParts(new Date(x.start));
      expect(p.h).toBeGreaterThanOrEqual(10);
      expect(p.h * 60 + p.min + 60).toBeLessThanOrEqual(19 * 60);
    }
  });

  it('keeps a travel buffer around existing visits', () => {
    const busy = [{ start: istInstant(2026, 11, 14, 11), end: istInstant(2026, 11, 14, 12) }];
    const s = findSlots({ now: MON_9, busy, limit: 3 });
    // 11:00 is busy; 12:00 and 12:30 are inside the 30 min buffer; 10:00 is before notice.
    expect(istParts(new Date(s[0]!.start))).toMatchObject({ h: 12, min: 30 });
    expect(clashes(new Date(s[0]!.start), new Date(s[0]!.end), busy, 30)).toBe(false);
  });

  it('spreads suggestions across days and skips closed days', () => {
    const s = findSlots({ now: MON_9, busy: [], limit: 6, closedDays: [1] });
    expect(new Set(s.map((x) => istParts(new Date(x.start)).day)).size).toBe(2);
    expect(s.every((x) => istParts(new Date(x.start)).dow !== 1)).toBe(true);
    expect(s[0]!.label.startsWith('Tomorrow')).toBe(true);
  });

  it('late evening rolls to the next day', () => {
    const s = findSlots({ now: istInstant(2026, 11, 14, 18), busy: [] });
    expect(istParts(new Date(s[0]!.start))).toMatchObject({ day: 15, h: 10 });
  });

  it('labels days in IST, not UTC', () => {
    // 00:30 IST on the 15th is still the 14th in UTC
    const now = istInstant(2026, 11, 15, 0, 30);
    expect(slotLabel(istInstant(2026, 11, 15, 10), now)).toBe('Today, 10:00 am');
    expect(slotLabel(istInstant(2026, 11, 19, 16, 30), now)).toBe('Saturday 19 Dec, 4:30 pm');
  });
});

describe('reminder plan', () => {
  it('queues 24 h and 2 h WhatsApp to the client, 2 h to the agent, and the missed check', () => {
    const start = istInstant(2026, 11, 16, 11);
    const p = reminderPlan(start, MON_9, { clientReachable: true });
    expect(p.map((r) => r.kind)).toEqual(['client_24h', 'client_2h', 'agent_2h', 'missed']);
    expect(start.getTime() - p[0]!.sendAt.getTime()).toBe(24 * 3_600_000);
    expect(p[3]!.sendAt.getTime() - start.getTime()).toBe(30 * 60_000);
    expect(p[3]!.entityType).toBe('visit_missed');
  });

  it('skips reminders already in the past and the client ones when opted out', () => {
    const start = istInstant(2026, 11, 14, 12); // 3 h away
    expect(reminderPlan(start, MON_9, { clientReachable: true }).map((r) => r.kind)).toEqual(['client_2h', 'agent_2h', 'missed']);
    expect(reminderPlan(start, MON_9, { clientReachable: false }).map((r) => r.kind)).toEqual(['agent_2h', 'missed']);
  });
});

describe('field', () => {
  it('measures check-in distance', () => {
    const office = { lat: 19.1364, lng: 72.8296 };
    expect(distanceM(office, office)).toBe(0);
    const d = distanceM(office, { lat: 19.1364, lng: 72.8396 }); // about 1 km east
    expect(d).toBeGreaterThan(1000);
    expect(d).toBeLessThan(1100);
    expect(travelMinutes(0)).toBe(5);
  });

  it('orders the day route by time and flags tight legs', () => {
    const r = orderRoute(
      [
        { id: 'b', start: istInstant(2026, 11, 14, 12), lat: 19.2, lng: 72.86 }, // about 8 km from a
        { id: 'a', start: istInstant(2026, 11, 14, 11), lat: 19.1364, lng: 72.8296 },
        { id: 'c', start: istInstant(2026, 11, 14, 16), lat: null, lng: null },
      ],
      { lat: 19.1364, lng: 72.8296 },
    );
    expect(r.stops.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(r.stops[0]!.distanceM).toBe(0);
    expect(r.stops[1]!.distanceM).toBeGreaterThan(7000);
    expect(r.tight).toEqual(['b']); // a ends 12:00, b starts 12:00
    expect(r.stops[2]!.distanceM).toBe(0);
  });

  it('allows only sensible status moves', () => {
    expect(canMove('scheduled', 'checked_in')).toBe(true);
    expect(canMove('checked_in', 'completed')).toBe(true);
    expect(canMove('completed', 'cancelled')).toBe(false);
    expect(canMove('cancelled', 'scheduled')).toBe(false);
    expect(clientCanChange('scheduled', istInstant(2026, 11, 14, 9, 30), MON_9)).toBe(false); // under an hour
    expect(clientCanChange('confirmed', istInstant(2026, 11, 14, 11), MON_9)).toBe(true);
    expect(clientCanChange('completed', istInstant(2026, 11, 15, 11), MON_9)).toBe(false);
  });

  it('makes codes and validates inputs', () => {
    expect(visitCode(new Date(Date.UTC(2026, 11, 1)), () => 0.0421)).toBe('VIS-2612-0421');
    const b = bookVisitInput.parse({ leadId: '0190a0b0-0000-7000-8000-000000000001', start: '2026-12-15T05:30:00.000Z' });
    expect(b.durationMin).toBe(60);
    expect(b.listingIds).toEqual([]);
    expect(() => bookVisitInput.parse({ leadId: 'x', start: 'tomorrow' })).toThrow();
    expect(feedbackInput.parse({ id: '0190a0b0-0000-7000-8000-000000000001' }).nextStep).toBe('thinking');
  });
});

describe('calendar adapters', () => {
  it('mock upserts idempotently by visit id', async () => {
    const c = new MockCalendar();
    const e = { key: 'v1', agentUserId: 'u', agentEmail: null, title: 't', description: '', location: null, start: MON_9, end: MON_9, status: 'confirmed' as const };
    const a = await c.upsert(e);
    const b = await c.upsert({ ...e, title: 't2' });
    expect(a.externalId).toBe(b.externalId);
    expect(c.events.get('v1')!.title).toBe('t2');
    await c.remove('v1');
    expect(c.events.size).toBe(0);
  });

  it('google stays inert without LIVE_MODE and keys', async () => {
    expect(new GoogleCalendar({ LIVE_MODE: 'false', GOOGLE_CALENDAR_CLIENT_ID: 'x', GOOGLE_CALENDAR_CLIENT_SECRET: 'y' } as unknown as NodeJS.ProcessEnv).live).toBe(false);
    expect(new GoogleCalendar({ LIVE_MODE: 'true' } as unknown as NodeJS.ProcessEnv).live).toBe(false);
    await expect(new GoogleCalendar({} as unknown as NodeJS.ProcessEnv).upsert()).rejects.toThrow(/not configured/);
  });
});
