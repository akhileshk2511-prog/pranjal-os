// M6 lane C, pure logic: mock call lifecycle, status transitions, masking, retry rules, DND and 140-series gates.
import { describe, expect, it } from 'vitest';
import { mockOutcome, planOutbound } from '@/integrations/telephony/mock';
import { toneWav } from '@/integrations/telephony/wav';
import type { TelephonyEvent } from '@/integrations/telephony/types';
import { maskPhone } from '@/lib/rbac';
import { complianceCheck, dedupeRows, initialScrub, mockDndRegistered, nextAttempt, progressPercent, withinCallingHours } from '@/modules/call-queues/service';
import { callTitle, formatDuration, is140Series, isConnected, nextStatus, recordingPath, type CallStatus } from '@/modules/calls/service';

const START = new Date('2026-12-14T05:30:00Z'); // 11:00 IST Monday

function run(customer: string): { status: CallStatus; answered: boolean; events: TelephonyEvent[] } {
  const steps = planOutbound({ orgId: 'o', customerNumber: customer, agentNumber: '+919000000021', callerId: '+912240000100', record: true }, 'mock_x', START);
  let status: CallStatus = 'queued';
  let answered = false;
  for (const s of steps) {
    const n = nextStatus(status, s.event, answered);
    if (s.event.type === 'call.answered') answered = true;
    if (n) status = n;
  }
  return { status, answered, events: steps.map((s) => s.event) };
}

describe('mock telephony lifecycle', () => {
  it('picks the outcome from the last digit', () => {
    expect(mockOutcome('+91 90000 30010')).toBe('no_answer');
    expect(mockOutcome('+919000030019')).toBe('busy');
    expect(mockOutcome('+919000030018')).toBe('failed');
    expect(mockOutcome('+919000030014')).toBe('completed');
  });

  it('answered call: ringing, answered, ended, then a recording, in time order', () => {
    const r = run('+919000030014');
    expect(r.events.map((e) => e.type)).toEqual(['call.ringing', 'call.answered', 'call.ended', 'recording.ready']);
    expect(r.status).toBe('completed');
    const times = r.events.map((e) => Date.parse(e.at));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    const ended = r.events.find((e) => e.type === 'call.ended')!;
    expect(ended.talkSeconds).toBeGreaterThanOrEqual(25);
    expect(r.events.at(-1)!.recordingUrl).toMatch(/^mock:\/\/recording\/mock_x\?seconds=\d+$/);
    // Every event carries the org and never a real-looking agent number as the "to" leg.
    expect(r.events.every((e) => e.orgId === 'o' && e.to === '+919000030014')).toBe(true);
  });

  it('no answer, busy and failed end without a recording', () => {
    expect(run('+919000030010')).toMatchObject({ status: 'no_answer', answered: false });
    expect(run('+919000030019').status).toBe('busy');
    expect(run('+919000030018').status).toBe('failed');
    expect(run('+919000030010').events.some((e) => e.type === 'recording.ready')).toBe(false);
  });

  it('is deterministic per provider call id', () => {
    const a = planOutbound({ orgId: 'o', customerNumber: '+919000030014', agentNumber: 'a' }, 'mock_same', START);
    const b = planOutbound({ orgId: 'o', customerNumber: '+919000030014', agentNumber: 'a' }, 'mock_same', START);
    expect(a).toEqual(b);
  });

  it('generates a small valid WAV for mock recordings', () => {
    const w = toneWav(2, 7);
    expect(w.subarray(0, 4).toString()).toBe('RIFF');
    expect(w.subarray(8, 12).toString()).toBe('WAVE');
    expect(w.length).toBeGreaterThan(16_000);
  });
});

describe('call status transitions', () => {
  const ev = (type: TelephonyEvent['type'], extra: Partial<TelephonyEvent> = {}) => ({ type, direction: 'outbound' as const, ...extra });

  it('ignores late, duplicate and backwards events', () => {
    expect(nextStatus('completed', ev('call.answered'), true)).toBeNull();
    expect(nextStatus('in_progress', ev('call.ringing'), true)).toBeNull();
    expect(nextStatus('ringing', ev('call.ringing'), false)).toBeNull();
    expect(nextStatus('cancelled', ev('call.ended', { endReason: 'completed' }), false)).toBeNull();
    expect(nextStatus('completed', ev('recording.ready'), true)).toBeNull();
  });

  it('agent hang up after talking is completed; before answer is cancelled', () => {
    expect(nextStatus('in_progress', ev('call.ended', { endReason: 'cancelled' }), true)).toBe('completed');
    expect(nextStatus('ringing', ev('call.ended', { endReason: 'cancelled' }), false)).toBe('cancelled');
  });

  it('an inbound call that nobody answered is missed', () => {
    expect(nextStatus('ringing', { type: 'call.ended', direction: 'inbound', endReason: 'no_answer' }, false)).toBe('missed');
    expect(nextStatus('ringing', { type: 'call.missed', direction: 'inbound' }, false)).toBe('missed');
    expect(nextStatus('in_progress', { type: 'call.ended', direction: 'inbound', endReason: 'completed' }, true)).toBe('completed');
  });

  it('connected means somebody spoke', () => {
    expect(isConnected({ status: 'in_progress' })).toBe(true);
    expect(isConnected({ status: 'completed', answeredAt: new Date() })).toBe(true);
    expect(isConnected({ status: 'no_answer' })).toBe(false);
  });

  it('titles, durations and the recording route', () => {
    expect(callTitle('outbound', 'completed')).toBe('Outgoing call: Connected');
    expect(callTitle('inbound', 'missed')).toBe('Missed call');
    expect(formatDuration(185)).toBe('3m 05s');
    expect(formatDuration(9)).toBe('9s');
    expect(recordingPath('abc')).toBe('/api/calls/abc/recording');
  });
});

describe('masking', () => {
  it('callers only ever see a masked number', () => {
    expect(maskPhone('+919000030014')).toBe('+91 9XXXX XX014');
    expect(maskPhone('+91 90000 30014')).not.toContain('30014');
  });
});

describe('retry rules', () => {
  const rules = { maxAttempts: 3, byDisposition: { busy: 15 } };
  const now = new Date('2026-12-14T06:00:00Z');
  const d = (key: string, category: Parameters<typeof nextAttempt>[0]['disposition']['category'], endsQueueItem = false, retryAfterMinutes: number | null = null) => ({ key, category, endsQueueItem, retryAfterMinutes });

  it('retries not-connected outcomes until max attempts', () => {
    const a = nextAttempt({ attempts: 1, disposition: d('no_answer', 'not_connected', false, 120) }, rules, now);
    expect(a.status).toBe('pending');
    expect(a.nextAttemptAt!.getTime() - now.getTime()).toBe(120 * 60_000);
    expect(nextAttempt({ attempts: 1, disposition: d('busy', 'not_connected', false, 30) }, rules, now).nextAttemptAt!.getTime() - now.getTime()).toBe(15 * 60_000);
    expect(nextAttempt({ attempts: 3, disposition: d('no_answer', 'not_connected', false, 120) }, rules, now).status).toBe('max_attempts');
  });

  it('ends, blocks or keeps the item with the caller', () => {
    expect(nextAttempt({ attempts: 1, disposition: d('interested', 'connected_positive', true) }, rules, now).status).toBe('done');
    expect(nextAttempt({ attempts: 1, disposition: d('dnd', 'dnd', true) }, rules, now).status).toBe('dnd_blocked');
    const cb = nextAttempt({ attempts: 1, disposition: d('call_back', 'callback', false, 60), followUpAt: new Date('2026-12-15T05:30:00Z') }, rules, now);
    expect(cb).toMatchObject({ status: 'pending', keepWithCaller: true });
    expect(cb.nextAttemptAt!.toISOString()).toBe('2026-12-15T05:30:00.000Z');
  });

  it('progress counts finished items', () => {
    expect(progressPercent({ total: 10, done: 3, skipped: 1, dndBlocked: 1, maxAttempts: 0 })).toBe(50);
    expect(progressPercent({ total: 0, done: 0, skipped: 0, dndBlocked: 0, maxAttempts: 0 })).toBe(0);
  });
});

describe('TRAI: DND scrub and 140-series', () => {
  it('recognises 140-series numbers', () => {
    expect(is140Series('1409000001')).toBe(true);
    expect(is140Series('+91 140 900 0001')).toBe(true);
    expect(is140Series('01409000001')).toBe(true);
    expect(is140Series('+912240000100')).toBe(false);
    expect(is140Series(null)).toBe(false);
  });

  it('blocks cold lists without a 140-series caller ID', () => {
    expect(complianceCheck({ listKind: 'cold', uses140Series: false, callerIdNumber: null, dndScrub: 'pending' })).toMatchObject({ ok: false, needsScrub: true });
    expect(complianceCheck({ listKind: 'cold', uses140Series: true, callerIdNumber: '+912240000100', dndScrub: 'pending' }).ok).toBe(false);
    expect(complianceCheck({ listKind: 'cold', uses140Series: true, callerIdNumber: '1409000001', dndScrub: 'pending' })).toEqual({ ok: true, problems: [], needsScrub: true });
    expect(complianceCheck({ listKind: 'cold', uses140Series: true, callerIdNumber: '1409000001', dndScrub: 'done' }).needsScrub).toBe(false);
  });

  it('enquired lists need neither', () => {
    expect(complianceCheck({ listKind: 'enquired', uses140Series: false, callerIdNumber: null, dndScrub: 'not_required' })).toEqual({ ok: true, problems: [], needsScrub: false });
    expect(initialScrub('enquired')).toBe('not_required');
    expect(initialScrub('cold')).toBe('pending');
  });

  it('mock DND registry is deterministic', () => {
    expect(mockDndRegistered('+919000008013')).toBe(true);
    expect(mockDndRegistered('+919000008031')).toBe(true);
    expect(mockDndRegistered('+919000008014')).toBe(false);
  });

  it('calling hours are checked in IST', () => {
    const h = { from: '09:00', to: '21:00', days: [1, 2, 3, 4, 5, 6] };
    expect(withinCallingHours(h, new Date('2026-12-14T05:30:00Z'))).toBe(true); // Mon 11:00 IST
    expect(withinCallingHours(h, new Date('2026-12-14T16:00:00Z'))).toBe(false); // Mon 21:30 IST
    expect(withinCallingHours(h, new Date('2026-12-13T05:30:00Z'))).toBe(false); // Sunday
  });

  it('uploaded lists drop duplicates and junk', () => {
    const r = dedupeRows([{ phone: '+91 90000 08001' }, { phone: '9000008001' }, { phone: '123' }, { phone: '09000008002' }]);
    expect(r).toMatchObject({ duplicates: 1, invalid: 1 });
    expect(r.rows).toHaveLength(2);
  });
});
