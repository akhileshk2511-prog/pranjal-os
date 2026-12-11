// Tasks (M4 C4): recurrence, grouping and due presets.
import { describe, expect, it } from 'vitest';
import { istInstant } from '@/modules/routing/time';
import { defaultTitle, duePresets, formatRRule, groupTasks, nextOccurrence, parseRRule } from '@/modules/tasks/service';
import { taskInput } from '@/modules/tasks/schema';

const at = (date: string, hhmm: string) => istInstant(date, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)));
const MON = '2026-12-14';

describe('recurrence', () => {
  it('parses and formats the supported subset', () => {
    const r = parseRRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;COUNT=4');
    expect(r).toEqual({ freq: 'WEEKLY', interval: 2, byDay: [1, 4], count: 4, until: null });
    expect(formatRRule(r!)).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;COUNT=4');
    expect(parseRRule('FREQ=HOURLY')).toBeNull();
  });

  it('next occurrence keeps the IST time of day', () => {
    expect(nextOccurrence('FREQ=DAILY', at(MON, '09:30'))!.toISOString()).toBe(at('2026-12-15', '09:30').toISOString());
    expect(nextOccurrence('FREQ=WEEKLY', at(MON, '18:00'))!.toISOString()).toBe(at('2026-12-21', '18:00').toISOString());
    expect(nextOccurrence('FREQ=WEEKLY;BYDAY=MO,TH', at(MON, '10:00'))!.toISOString()).toBe(at('2026-12-17', '10:00').toISOString());
    expect(nextOccurrence('FREQ=WEEKLY;BYDAY=MO,TH', at('2026-12-17', '10:00'))!.toISOString()).toBe(at('2026-12-21', '10:00').toISOString());
    expect(nextOccurrence('FREQ=MONTHLY', at('2027-01-31', '10:00'))!.toISOString()).toBe(at('2027-02-28', '10:00').toISOString());
  });

  it('COUNT and UNTIL end the series', () => {
    expect(nextOccurrence('FREQ=DAILY;COUNT=3', at(MON, '10:00'), 2)).not.toBeNull();
    expect(nextOccurrence('FREQ=DAILY;COUNT=3', at(MON, '10:00'), 3)).toBeNull();
    expect(nextOccurrence('FREQ=DAILY;UNTIL=20261215', at('2026-12-15', '10:00'))).toBeNull();
  });
});

describe('grouping', () => {
  const now = at(MON, '12:00');
  it('overdue, today, tomorrow, upcoming, no date, done', () => {
    const g = groupTasks(
      [
        { id: 'a', dueAt: at(MON, '11:00'), status: 'open' },
        { id: 'b', dueAt: at(MON, '18:00'), status: 'open' },
        { id: 'c', dueAt: at('2026-12-15', '10:00'), status: 'snoozed' },
        { id: 'd', dueAt: at('2026-12-20', '10:00'), status: 'open' },
        { id: 'e', dueAt: null, status: 'open' },
        { id: 'f', dueAt: at(MON, '09:00'), status: 'done' },
        { id: 'g', dueAt: at('2026-12-10', '10:00').toISOString(), status: 'open' },
      ],
      now,
    );
    expect(Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((t) => t.id)]))).toEqual({
      overdue: ['g', 'a'],
      today: ['b'],
      tomorrow: ['c'],
      upcoming: ['d'],
      someday: ['e'],
      done: ['f'],
    });
  });

  it('due presets', () => {
    const p = duePresets(at(MON, '12:07'));
    expect(p.map((x) => x.label)).toEqual(['In 1 hour', 'Today 6 PM', 'Tomorrow 10 AM', 'Next Monday 10 AM']);
    expect(p[0]!.at.toISOString()).toBe(at(MON, '13:15').toISOString());
    expect(p[3]!.at.toISOString()).toBe(at('2026-12-21', '10:00').toISOString());
    expect(duePresets(at(MON, '19:00')).map((x) => x.key)).not.toContain('today6');
  });

  it('default titles and validation', () => {
    expect(defaultTitle('callback', 'Rohan')).toBe('Call back Rohan');
    expect(taskInput.safeParse({ type: 'callback', title: '' }).success).toBe(false);
    expect(taskInput.safeParse({ type: 'callback', title: 'x', recurrenceRule: 'FREQ=YEARLY' }).success).toBe(false);
    expect(taskInput.safeParse({ type: 'meeting', title: 'x', dueAt: '2026-12-14T10:00:00+05:30', recurrenceRule: 'FREQ=WEEKLY;BYDAY=MO' }).success).toBe(true);
  });
});
