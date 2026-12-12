import { describe, expect, it } from 'vitest';
import { connectRate, dialerReducer, initialDialerState, progressLabel, type DialerEvent, type DialerState } from '@/modules/dialer/machine';
import { callbackAt, nextAttempt, type DispositionLike } from '@/modules/dialer/retry';
import { renderScript, scriptVariables, searchObjections } from '@/modules/scripts/render';
import { badgesFor, computeKpis, formatDuration, rankCallers, streakDays, targetProgress, type CallFact } from '@/modules/calling-kpis/service';
import { DEFAULT_DISPOSITIONS, defaultDispositionKey } from '@/modules/dialer/dispositions';
import { QA_MAX, qaBand, scoreTotal } from '@/modules/calling-kpis/qa';

const item = (n: number) => ({ itemId: `i${n}`, leadId: `l${n}`, contactId: `c${n}`, name: `Lead ${n}`, attempts: 0 });
const run = (s: DialerState, ...events: DialerEvent[]) => events.reduce(dialerReducer, s);

describe('dialer machine', () => {
  it('preview mode waits for CALL, then walks the call lifecycle to the outcome form', () => {
    let s = run(initialDialerState('preview'), { type: 'START', mode: 'preview', total: 3, done: 0 }, { type: 'LOADED', item: item(1) });
    expect(s.phase).toBe('previewing');
    s = run(s, { type: 'CALL' }, { type: 'DIAL_STARTED', callId: 'c1' }, { type: 'ANSWERED' });
    expect(s.phase).toBe('in_call');
    s = run(s, { type: 'HANGUP', status: 'completed', talkSeconds: 42 });
    expect(s.phase).toBe('outcome');
    expect(s.stats).toMatchObject({ dials: 1, connects: 1, talkSeconds: 42 });
    s = run(s, { type: 'OUTCOME_SAVED', ended: true });
    expect(s.phase).toBe('loading');
    expect(progressLabel(s.stats)).toBe('1/3');
  });

  it('power mode dials automatically after the wrap-up countdown', () => {
    let s = run(initialDialerState('power', 2), { type: 'START', mode: 'power', wrapUpSeconds: 2, total: 2, done: 0 }, { type: 'LOADED', item: item(1) });
    expect(s.phase).toBe('dialing');
    s = run(s, { type: 'DIAL_STARTED', callId: 'c1' }, { type: 'HANGUP', status: 'no_answer' }, { type: 'OUTCOME_SAVED', ended: true });
    expect(s.phase).toBe('wrap_up');
    expect(s.wrapRemaining).toBe(2);
    s = run(s, { type: 'TICK' });
    expect(s.wrapRemaining).toBe(1);
    s = run(s, { type: 'TICK' });
    expect(s.phase).toBe('loading');
    s = run(s, { type: 'LOADED', item: item(2) });
    expect(s.phase).toBe('dialing');
    expect(s.stats.dials).toBe(2);
    expect(connectRate(s.stats)).toBe(0);
  });

  it('NEXT skips the wait, SKIP skips a preview, empty queue ends the session', () => {
    let s = run(initialDialerState('power', 5), { type: 'START', mode: 'power', total: 1, done: 0 }, { type: 'LOADED', item: item(1) }, { type: 'DIAL_STARTED', callId: 'x' }, { type: 'HANGUP', status: 'busy' }, { type: 'OUTCOME_SAVED', ended: true }, { type: 'NEXT' });
    expect(s.phase).toBe('loading');
    s = run(s, { type: 'LOADED', item: null });
    expect(s.phase).toBe('done');
    let p = run(initialDialerState('preview'), { type: 'START', mode: 'preview', total: 2, done: 0 }, { type: 'LOADED', item: item(1) }, { type: 'SKIP' });
    expect(p.phase).toBe('loading');
    p = run(p, { type: 'CALL' });
    expect(p.phase).toBe('loading');
  });

  it('pause during a call takes effect after the outcome; resume continues', () => {
    let s = run(initialDialerState('power'), { type: 'START', mode: 'power', total: 5, done: 0 }, { type: 'LOADED', item: item(1) }, { type: 'DIAL_STARTED', callId: 'x' }, { type: 'PAUSE' });
    expect(s.phase).toBe('ringing');
    s = run(s, { type: 'HANGUP', status: 'no_answer' }, { type: 'OUTCOME_SAVED', ended: true });
    expect(s.phase).toBe('paused');
    s = run(s, { type: 'RESUME' });
    expect(s.phase).toBe('loading');
  });

  it('a failed dial returns to the preview with an error and never gets stuck', () => {
    const s = run(initialDialerState('preview'), { type: 'START', mode: 'preview', total: 1, done: 0 }, { type: 'LOADED', item: item(1) }, { type: 'CALL' }, { type: 'DIAL_FAILED', error: 'No number' });
    expect(s.phase).toBe('previewing');
    expect(s.error).toBe('No number');
    expect(s.stats.dials).toBe(0);
  });

  it('ignores events that do not fit the phase', () => {
    const s0 = initialDialerState();
    expect(dialerReducer(s0, { type: 'HANGUP', status: 'completed' })).toBe(s0);
    expect(dialerReducer(s0, { type: 'ANSWERED' })).toBe(s0);
  });
});

describe('retry rules', () => {
  const now = new Date('2026-12-10T06:00:00Z'); // 11:30 IST Thursday
  const d = (p: Partial<DispositionLike>): DispositionLike => ({ key: 'x', category: 'not_connected', endsQueueItem: false, retryAfterMinutes: null, ...p });
  const rules = { maxAttempts: 3, byDisposition: { no_answer: 30 } };

  it('retries a no answer after the configured wait, until max attempts', () => {
    const a = nextAttempt({ attempts: 1, disposition: d({ key: 'no_answer' }) }, rules, now);
    expect(a.status).toBe('pending');
    expect(a.nextAttemptAt!.getTime() - now.getTime()).toBe(30 * 60_000);
    expect(nextAttempt({ attempts: 3, disposition: d({ key: 'no_answer' }) }, rules, now).status).toBe('max_attempts');
  });
  it('dnd blocks, wrong number and connected outcomes end the item', () => {
    expect(nextAttempt({ attempts: 1, disposition: d({ category: 'dnd' }) }, rules, now).status).toBe('dnd_blocked');
    expect(nextAttempt({ attempts: 1, disposition: d({ category: 'wrong_number' }) }, rules, now).status).toBe('done');
    expect(nextAttempt({ attempts: 1, disposition: d({ category: 'connected_positive', endsQueueItem: true }) }, rules, now).status).toBe('done');
  });
  it('callbacks stay with the caller at the chosen time', () => {
    const at = new Date('2026-12-11T05:30:00Z');
    const a = nextAttempt({ attempts: 1, disposition: d({ category: 'callback' }), followUpAt: at }, rules, now);
    expect(a).toMatchObject({ status: 'pending', keepWithCaller: true, finished: true });
    expect(a.nextAttemptAt).toEqual(at);
  });
  it('callback presets land on IST business times', () => {
    expect(callbackAt('tomorrow_11am', now).toISOString()).toBe('2026-12-11T05:30:00.000Z');
    expect(callbackAt('today_6pm', now).toISOString()).toBe('2026-12-10T12:30:00.000Z');
    expect(callbackAt('next_week', now).toISOString()).toBe('2026-12-14T05:30:00.000Z');
    expect(callbackAt('in_1h', now).getTime() - now.getTime()).toBe(3_600_000);
  });
});

describe('scripts', () => {
  it('renders variables with fallbacks and never shows raw braces', () => {
    const out = renderScript('Hi {{lead.first_name}}, this is {{caller.first_name}} from {{org.name}}. Budget {{lead.budget | flexible}}. {{lead.unknown}}', {
      'lead.first_name': 'Rahul', 'caller.first_name': 'Asha', 'org.name': 'Pranjal Properties',
    });
    expect(out).toBe('Hi Rahul, this is Asha from Pranjal Properties. Budget flexible. [unknown]');
    expect(scriptVariables('{{a.b}} {{ c }} {{a.b}}')).toEqual(['a.b', 'c']);
  });
  it('ranks objection snippets by trigger matches', () => {
    const list = [{ trigger: 'Too expensive', reply: 'We have options' }, { trigger: 'Busy now', reply: 'expensive time? call later' }];
    expect(searchObjections(list, 'expensive').map((o) => o.trigger)).toEqual(['Too expensive', 'Busy now']);
    expect(searchObjections(list, 'nothing')).toEqual([]);
  });
});

describe('calling KPIs', () => {
  const t = new Date('2026-12-10T06:00:00Z');
  const f = (p: Partial<CallFact>): CallFact => ({ userId: 'u1', startedAt: t, answered: false, talkSeconds: 0, durationSeconds: 20, dispositionCategory: null, ...p });
  const calls = [
    f({ answered: true, talkSeconds: 120, wrapSeconds: 30, firstContactSeconds: 300, ledToVisit: true }),
    f({ answered: true, talkSeconds: 60 }),
    f({}),
    f({ userId: 'u2', answered: true, talkSeconds: 500 }),
  ];
  it('computes dials, connects, talk, handle time, first contact and conversion', () => {
    const k = computeKpis('u1', calls, [{ userId: 'u1', dueAt: t, calledAt: new Date(t.getTime() + 10 * 60_000) }, { userId: 'u1', dueAt: t, calledAt: null }]);
    expect(k).toMatchObject({ dials: 3, connects: 2, connectRate: 67, talkSeconds: 180, avgHandleSeconds: 105, avgFirstContactSeconds: 300, callbacksDue: 2, callbacksKept: 1, visits: 1, conversionRate: 50 });
  });
  it('ranks by connects then talk time, and tracks targets and badges', () => {
    const r = rankCallers([computeKpis('u1', calls), computeKpis('u2', calls)]);
    expect(r.map((x) => x.userId)).toEqual(['u1', 'u2']);
    const tp = targetProgress(computeKpis('u1', calls), { dials: 6, connects: 2 });
    expect(tp).toEqual([
      { metric: 'dials', target: 6, actual: 3, percent: 50, met: false },
      { metric: 'connects', target: 2, actual: 2, percent: 100, met: true },
    ]);
    expect(badgesFor(computeKpis('u1', calls), 5).filter((b) => b.earned).map((b) => b.key)).toEqual(['first_connect', 'visit_setter', 'streak_5']);
  });
  it('counts streaks over working days and skips Sundays', () => {
    // Thursday 10 Dec 2026; Sunday 6 Dec is skipped.
    const daily = { '2026-12-10': 80, '2026-12-09': 90, '2026-12-08': 85, '2026-12-07': 80, '2026-12-05': 81, '2026-12-04': 10 };
    expect(streakDays(daily, 80, t)).toBe(5);
    expect(streakDays({ '2026-12-09': 90 }, 80, t)).toBe(1);
  });
  it('formats durations', () => {
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(125)).toBe('2m 05s');
    expect(formatDuration(3725)).toBe('1h 2m');
  });
});

describe('dialer extras', () => {
  it('power mode with 0 s wrap-up loads the next lead straight after the outcome', () => {
    let s = run(initialDialerState('power', 0), { type: 'START', mode: 'power', wrapUpSeconds: 0, total: 2, done: 0 }, { type: 'LOADED', item: item(1) });
    expect(s.phase).toBe('dialing');
    s = run(s, { type: 'DIAL_STARTED', callId: 'c1' }, { type: 'HANGUP', status: 'no_answer' }, { type: 'OUTCOME_SAVED', ended: true });
    expect(s.phase).toBe('loading');
    expect(s.stats).toMatchObject({ done: 1, dials: 1, connects: 0 });
  });
  it('preselects the obvious disposition for calls that did not connect', () => {
    expect(defaultDispositionKey('no_answer', false)).toBe('no_answer');
    expect(defaultDispositionKey('busy', false)).toBe('busy');
    expect(defaultDispositionKey('failed', false)).toBe('switched_off');
    expect(defaultDispositionKey('cancelled', false)).toBe('no_answer');
    expect(defaultDispositionKey('completed', true)).toBeNull();
    expect(DEFAULT_DISPOSITIONS.map((d) => d.hotkey)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  });
  it('scores QA scorecards as a clamped percentage with bands', () => {
    expect(QA_MAX).toBe(60);
    expect(scoreTotal([{ criterion: 'a', score: 5, max: 5 }, { criterion: 'b', score: 15, max: 10 }, { criterion: 'c', score: 0, max: 5 }])).toBe(75);
    expect(scoreTotal([])).toBe(0);
    expect(qaBand(85).tone).toBe('success');
    expect(qaBand(65).tone).toBe('warning');
    expect(qaBand(40).tone).toBe('danger');
  });
});
