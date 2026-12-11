// First-contact SLA (M4 C4): badge state and the escalation ladder with a fake clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ESCALATION } from '@/modules/routing/service';
import { dueSteps, ladder, slaDueAt, slaStatus } from '@/modules/routing/sla';
import { istInstant, type Calendar } from '@/modules/routing/time';

const at = (date: string, hhmm: string) => istInstant(date, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)));
const MON = '2026-12-14';
const cal: Calendar = { hours: { mon: ['10:00', '20:00'], tue: ['10:00', '20:00'] }, holidays: [] };

describe('slaStatus', () => {
  beforeEach(() => vi.useFakeTimers({ now: at(MON, '11:00') }));
  afterEach(() => vi.useRealTimers());

  it('walks on track, due soon, breached, met', () => {
    const lead = { slaDueAt: at(MON, '11:05'), firstContactedAt: null, status: 'new' };
    expect(slaStatus(lead).state).toBe('on_track');
    expect(slaStatus(lead).label).toBe('First call due in 5 min');
    vi.setSystemTime(at(MON, '11:04'));
    expect(slaStatus(lead).state).toBe('due_soon');
    vi.setSystemTime(at(MON, '11:12'));
    expect(slaStatus(lead)).toMatchObject({ state: 'breached', tone: 'danger', label: 'SLA breached 7 min ago' });
    expect(slaStatus({ ...lead, firstContactedAt: at(MON, '11:03') })).toMatchObject({ state: 'met', label: 'Contacted in time' });
    expect(slaStatus({ ...lead, firstContactedAt: at(MON, '11:09') })).toMatchObject({ state: 'met', label: 'Contacted late' });
    expect(slaStatus({ ...lead, status: 'won' }).state).toBe('none');
    expect(slaStatus({ slaDueAt: null, firstContactedAt: null }).state).toBe('none');
  });
});

describe('ladder', () => {
  it('a 9 PM lead is due 5 working minutes after opening', () => {
    expect(slaDueAt(cal, at(MON, '21:00'), 5).toISOString()).toBe(at('2026-12-15', '10:05').toISOString());
  });

  it('runs remind, manager, reassign and WhatsApp in order as the clock moves', () => {
    const due = at(MON, '11:05');
    const plan = ladder(cal, due, DEFAULT_ESCALATION);
    expect(plan.map((s) => s.action)).toEqual(['notify_owner', 'notify_manager', 'reassign', 'send_whatsapp']);
    expect(dueSteps(plan, 0, at(MON, '11:04'))).toHaveLength(0);
    expect(dueSteps(plan, 0, at(MON, '11:05')).map((s) => s.action)).toEqual(['notify_owner']);
    expect(dueSteps(plan, 1, at(MON, '11:10')).map((s) => s.action)).toEqual(['notify_manager']);
    expect(dueSteps(plan, 2, at(MON, '11:15')).map((s) => s.action)).toEqual(['reassign', 'send_whatsapp']);
    // A worker that was down catches up on everything due.
    expect(dueSteps(plan, 0, at(MON, '12:00'))).toHaveLength(4);
  });

  it('ladder steps pause overnight', () => {
    const plan = ladder(cal, at(MON, '19:58'), DEFAULT_ESCALATION);
    expect(plan[1]!.at.toISOString()).toBe(at('2026-12-15', '10:03').toISOString());
  });
});
